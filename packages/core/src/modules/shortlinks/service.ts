import { randomBytes } from 'node:crypto';

import {
  can,
  type Shortener,
  type ShortenerConnectError,
  type ShortenerConnectResult,
  ShortenerProvider,
  type ShortLink,
} from '@socioboard/contracts';
import type { Prisma } from '@socioboard/db';
import { isProviderError, type LinkShortener } from '@socioboard/providers';

import {
  AppError,
  conflict,
  newId,
  notFound,
  typedEvents,
  type AuthContext,
  type Clock,
  type Crypto,
  type Db,
  type EventBus,
  type Kv,
  type Logger,
  type MemberContext,
  type MembershipLookup,
} from '../../platform';
import type { ShortenerEvents } from './events';

export interface ShortLinkServiceDeps {
  db: Db;
  crypto: Crypto;
  kv: Kv;
  clock: Clock;
  logger: Logger;
  events: EventBus<Record<string, unknown>>;
  /** The web app's origin; Bitly sends the browser back to `<appUrl>/api/oauth/bitly/callback`. */
  appUrl: string;
  lookupMembership: MembershipLookup;
  /** The shorteners this server has keys for (Bitly, when BITLY_CLIENT_ID/SECRET are set). */
  shorteners: Partial<Record<ShortenerProvider, LinkShortener>>;
}

/** A sign-in attempt must come back within this long, and only once (like social logins). */
const STATE_TTL_SEC = 10 * 60;
const stateKey = (state: string) => `shortener-oauth:${state}`;

interface PendingConnect {
  workspaceId: string;
  userId: string;
  provider: ShortenerProvider;
}

/** Links longer than the contract's limit are left as they are. */
const MAX_URL = 2048;
/** Characters that end a sentence rather than a link ("see https://x.com/a."). */
const TRAILING = /[.,!?;:'"\]}>]+$/;

/** Where each http(s) link sits in `text`, without the punctuation around it. */
export function linkSpans(text: string): { start: number; end: number; url: string }[] {
  const spans: { start: number; end: number; url: string }[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/gi)) {
    let link = match[0].replace(TRAILING, '');
    // A closing bracket belongs to the link only when it opened one: "(see https://x.com/a)".
    while (link.endsWith(')') && count(link, '(') < count(link, ')')) {
      link = link.slice(0, -1).replace(TRAILING, '');
    }
    if (link.length > MAX_URL) continue;
    try {
      const url = new URL(link);
      if (url.hostname.includes('.')) {
        spans.push({ start: match.index, end: match.index + link.length, url: link });
      }
    } catch {
      // Not a URL after all.
    }
  }
  return spans;
}

/** The http(s) links in `text`, in order. */
export const findLinks = (text: string) => linkSpans(text).map((s) => s.url);

const count = (s: string, ch: string) => s.split(ch).length - 1;

const connectionInclude = { connectedBy: { select: { id: true, name: true } } } as const;
type ConnectionRow = Prisma.ShortenerConnectionGetPayload<{ include: typeof connectionInclude }>;

export function createShortLinkService(deps: ShortLinkServiceDeps) {
  const { db, crypto, kv, clock, logger } = deps;
  const events = typedEvents<ShortenerEvents>(deps.events);
  const scoped = (workspaceId: string) => db.forWorkspace(workspaceId);
  const redirectUri = (provider: ShortenerProvider) =>
    new URL(`/api/oauth/${provider}/callback`, deps.appUrl).toString();

  const toShortener = (c: ConnectionRow): Shortener => ({
    provider: c.provider,
    accountName: c.accountName,
    domain: c.defaultDomain,
    autoShorten: c.autoShorten,
    connectedBy: c.connectedBy,
    connectedAt: c.createdAt.toISOString(),
  });

  const toShortLink = (l: {
    id: string;
    longUrl: string;
    shortUrl: string;
    provider: ShortenerProvider;
    createdAt: Date;
  }): ShortLink => ({
    id: l.id,
    longUrl: l.longUrl,
    shortUrl: l.shortUrl,
    provider: l.provider,
    createdAt: l.createdAt.toISOString(),
  });

  function requireShortener(provider: ShortenerProvider): LinkShortener {
    const adapter = deps.shorteners[provider];
    if (!adapter) {
      throw notFound('SHORTENER_NOT_AVAILABLE', 'Link shortening is not set up on this server');
    }
    return adapter;
  }

  const findConnection = (workspaceId: string) =>
    scoped(workspaceId).shortenerConnection.findFirst({ include: connectionInclude });

  async function requireConnection(workspaceId: string) {
    const c = await findConnection(workspaceId);
    if (!c) throw conflict('SHORTENER_NOT_CONNECTED', 'Connect a link shortener first');
    return c;
  }

  // ---------------------------------------------------------------- settings

  async function get(member: MemberContext) {
    const c = await findConnection(member.workspaceId);
    return {
      available: Object.keys(deps.shorteners).length > 0,
      shortener: c ? toShortener(c) : null,
    };
  }

  async function update(caller: AuthContext, member: MemberContext, autoShorten: boolean) {
    const c = await requireConnection(member.workspaceId);
    const updated = await scoped(member.workspaceId).shortenerConnection.update({
      where: { id: c.id },
      data: { autoShorten },
      include: connectionInclude,
    });
    if (c.autoShorten !== autoShorten) {
      await events.emit('shortener.updated', {
        workspaceId: member.workspaceId,
        userId: caller.user.id,
        autoShorten,
      });
    }
    return toShortener(updated);
  }

  /** Links already shortened keep working: they live on the shortener, and in ShortLink. */
  async function disconnect(caller: AuthContext, member: MemberContext) {
    const c = await findConnection(member.workspaceId);
    if (!c) return;
    await scoped(member.workspaceId).shortenerConnection.deleteMany({ where: { id: c.id } });
    await events.emit('shortener.disconnected', {
      workspaceId: member.workspaceId,
      userId: caller.user.id,
      provider: c.provider,
    });
  }

  // ---------------------------------------------------------------- connect

  async function startConnect(
    caller: AuthContext,
    member: MemberContext,
    provider: ShortenerProvider,
  ) {
    const adapter = requireShortener(provider);
    if (!(await adapter.checkKeys({ redirectUri: redirectUri(provider) }))) {
      logger.error({ provider }, 'the shortener refused this server’s client ID or secret');
      throw new AppError(503, 'SHORTENER_KEYS_INVALID', 'The shortener refused this server’s keys');
    }
    const state = randomBytes(32).toString('base64url');
    const pending: PendingConnect = {
      workspaceId: member.workspaceId,
      userId: caller.user.id,
      provider,
    };
    await kv.set(stateKey(state), JSON.stringify(pending), STATE_TTL_SEC);
    return { authUrl: adapter.getAuthUrl({ state, redirectUri: redirectUri(provider) }) };
  }

  const home = (code: ShortenerConnectError) =>
    `${new URL('/', deps.appUrl).toString()}?connectError=${code}`;

  /**
   * The shortener sent the browser back. Returns where to send it next: the accounts page's
   * shortener tab with `?result=…` or `?error=…`. Never throws: every problem becomes a message.
   */
  async function handleCallback(
    providerParam: string,
    query: Record<string, unknown>,
    caller: AuthContext | null,
  ): Promise<string> {
    try {
      return await callback(providerParam, query, caller);
    } catch (err) {
      logger.error({ err, provider: providerParam }, 'shortener OAuth callback failed');
      return home('NETWORK_ERROR');
    }
  }

  async function callback(
    providerParam: string,
    query: Record<string, unknown>,
    caller: AuthContext | null,
  ): Promise<string> {
    const parsed = ShortenerProvider.safeParse(providerParam);
    if (!parsed.success) return home('NETWORK_NOT_ENABLED');
    const provider = parsed.data;
    const stateValue = typeof query.state === 'string' ? query.state : '';
    if (stateValue === '') return home('OAUTH_STATE_INVALID');

    // Read and removed at once: the state works once, even when the callback is replayed.
    const raw = await kv.getAndDelete(stateKey(stateValue));
    if (!raw) return home('OAUTH_STATE_INVALID');
    const row = JSON.parse(raw) as PendingConnect;
    const workspace = await db.client.workspace.findUnique({
      where: { id: row.workspaceId },
      select: { slug: true, deletedAt: true },
    });
    if (!workspace || workspace.deletedAt) return home('OAUTH_STATE_INVALID');
    const page = (params: Record<string, string>) =>
      new URL(
        `/w/${workspace.slug}/accounts/shortener?${new URLSearchParams(params).toString()}`,
        deps.appUrl,
      ).toString();
    const fail = (code: ShortenerConnectError) => page({ error: code });

    // The same browser session that started, still allowed to connect here. (Bitly is the only
    // shortener, and its callback is the only one: compare `row.provider` once there are more.)
    if (caller?.user.id !== row.userId) return fail('OAUTH_STATE_INVALID');
    const member = await deps.lookupMembership(row.userId, row.workspaceId);
    if (!member || !can(member.role, 'accounts:connect')) return fail('OAUTH_STATE_INVALID');

    if (query.error !== undefined) return fail('ACCESS_DENIED');
    const code = typeof query.code === 'string' ? query.code : '';
    if (code === '') return fail('ACCESS_DENIED');
    const adapter = deps.shorteners[provider];
    if (!adapter) return fail('NETWORK_NOT_ENABLED');

    let token: string;
    let account: Awaited<ReturnType<LinkShortener['getAccount']>>;
    try {
      token = await adapter.exchangeCode({ code, redirectUri: redirectUri(provider) });
      account = await adapter.getAccount(token);
    } catch (err) {
      logger.warn({ err, provider }, 'shortener code exchange failed');
      return fail('NETWORK_ERROR');
    }

    const fields = {
      provider,
      tokenEnc: crypto.encrypt(token),
      accountName: account.accountName,
      defaultDomain: account.domain,
      groupGuid: account.groupGuid,
      connectedById: row.userId,
    };
    const ws = scoped(row.workspaceId);
    const existing = await ws.shortenerConnection.findFirst();
    let result: ShortenerConnectResult;
    if (existing) {
      // Connecting again replaces the token (and the account, if another one signed in).
      await ws.shortenerConnection.update({ where: { id: existing.id }, data: fields });
      result = 'reconnected';
    } else {
      try {
        await ws.shortenerConnection.create({
          data: { id: newId(), workspaceId: row.workspaceId, ...fields },
        });
        result = 'connected';
      } catch (err) {
        // Finished twice at once: the other request created it; this one's token wins.
        const raced = await ws.shortenerConnection.findFirst();
        if (!raced) throw err;
        await ws.shortenerConnection.update({ where: { id: raced.id }, data: fields });
        result = 'reconnected';
      }
    }
    await events.emit('shortener.connected', {
      workspaceId: row.workspaceId,
      userId: row.userId,
      provider,
      accountName: account.accountName,
      reconnected: result === 'reconnected',
    });
    return page({ result });
  }

  // ---------------------------------------------------------------- shortening

  /**
   * The short link for `longUrl` made for this target (null: on demand), reusing an earlier one.
   * Throws the shortener's ProviderError when it has to ask and fails.
   */
  async function shortLinkFor(
    connection: {
      provider: ShortenerProvider;
      tokenEnc: string;
      defaultDomain: string;
      groupGuid: string | null;
    },
    workspaceId: string,
    longUrl: string,
    postTargetId: string | null,
  ) {
    const ws = scoped(workspaceId);
    const known = await ws.shortLink.findFirst({
      where: { longUrl, provider: connection.provider, postTargetId },
      orderBy: { createdAt: 'asc' },
    });
    if (known) return known;
    const adapter = requireShortener(connection.provider);
    const shortUrl = await adapter.shorten({
      token: crypto.decrypt(connection.tokenEnc),
      longUrl,
      domain: connection.defaultDomain,
      groupGuid: connection.groupGuid,
    });
    return ws.shortLink.create({
      data: {
        id: newId(),
        workspaceId,
        longUrl,
        shortUrl,
        provider: connection.provider,
        postTargetId,
        createdAt: clock.now(),
      },
    });
  }

  /** POST /shortlinks: shorten one link now. The same address gives the same short link. */
  async function shorten(member: MemberContext, longUrl: string): Promise<ShortLink> {
    const c = await requireConnection(member.workspaceId);
    try {
      return toShortLink(await shortLinkFor(c, member.workspaceId, longUrl, null));
    } catch (err) {
      if (err instanceof AppError || !isProviderError(err)) throw err;
      if (err.kind === 'auth') {
        throw conflict(
          'SHORTENER_REAUTH_REQUIRED',
          `${c.accountName} needs to be connected again: ${err.message}`,
        );
      }
      logger.warn({ err, workspaceId: member.workspaceId }, 'shortening a link failed');
      throw new AppError(502, 'SHORTENER_FAILED', err.message);
    }
  }

  /**
   * Publish time (auto-shorten on): every link in `text` becomes this target's own short link.
   * Never fails: a link the shortener can't shorten stays as it is, with a warning for the
   * delivery's history (shortlinks.md, Rules).
   */
  async function shortenForTarget(
    workspaceId: string,
    postTargetId: string,
    text: string,
  ): Promise<{ text: string; warnings: string[] }> {
    const links = [...new Set(findLinks(text))];
    if (links.length === 0) return { text, warnings: [] };
    let c: Awaited<ReturnType<typeof findConnection>>;
    try {
      c = await findConnection(workspaceId);
    } catch (err) {
      logger.warn({ err, postTargetId }, 'could not read the shortener connection');
      return { text, warnings: ['Links were not shortened: the shortener could not be reached'] };
    }
    if (!c?.autoShorten || !deps.shorteners[c.provider]) return { text, warnings: [] };

    const replacements = new Map<string, string>();
    const warnings: string[] = [];
    for (const longUrl of links) {
      // Already short on the shortener's own domain: nothing to do.
      if (new URL(longUrl).hostname === c.defaultDomain) continue;
      try {
        const link = await shortLinkFor(c, workspaceId, longUrl, postTargetId);
        replacements.set(longUrl, link.shortUrl);
      } catch (err) {
        logger.warn({ err, postTargetId }, 'auto-shorten failed; publishing the original link');
        const reason = isProviderError(err) ? err.message : 'the shortener failed';
        if (isProviderError(err) && err.kind === 'auth') {
          // The token is refused: every other link would fail the same way.
          warnings.push(`Links were not shortened: connect ${c.accountName} again (${reason})`);
          break;
        }
        warnings.push(`${longUrl} was not shortened: ${reason}`);
      }
    }
    // By position, from the end, so each link is replaced exactly where it was found.
    let out = text;
    for (const span of linkSpans(text).reverse()) {
      const short = replacements.get(span.url);
      if (short) out = out.slice(0, span.start) + short + out.slice(span.end);
    }
    return { text: out, warnings };
  }

  return { get, update, disconnect, startConnect, handleCallback, shorten, shortenForTarget };
}

export type ShortLinkService = ReturnType<typeof createShortLinkService>;
