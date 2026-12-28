// Link shortening (P3-B8) against Postgres and Valkey, with a fake Bitly: connecting through the
// OAuth callback (single-use state, same person, right role), the settings, shortening on demand
// (the same address gives the same link) with Bitly's errors, and auto-shorten at publish time,
// which never fails a post.
import {
  ErrorEnvelope,
  GetShortenerResponse,
  Post,
  Shortener,
  ShortLink,
  StartConnectResponse,
} from '@socioboard/contracts';
import { ProviderError, type LinkShortener } from '@socioboard/providers';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createPublishingServices } from '../../../domain';
import { createTestApp } from '../../../testing';
import { publishTarget, type PublishDeps } from '../../publishing';

/** A Bitly that answers what the test says; shortened links count up from 1. */
function fakeBitly() {
  const calls: string[] = [];
  const failNext: ProviderError[] = [];
  const keys = { ok: true };
  let n = 0;
  const adapter: LinkShortener = {
    id: 'bitly',
    getAuthUrl: ({ state, redirectUri }) =>
      `https://bitly.com/oauth/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
    checkKeys: () => Promise.resolve(keys.ok),
    exchangeCode({ code }) {
      if (code === 'bad') {
        return Promise.reject(new ProviderError({ kind: 'auth', message: 'invalid_grant' }));
      }
      return Promise.resolve(`token-${code}`);
    },
    getAccount: (token) =>
      Promise.resolve({
        accountName: token.replace('token-', ''),
        domain: 'bit.ly',
        groupGuid: 'Bg1',
      }),
    shorten({ longUrl }) {
      calls.push(longUrl);
      const err = failNext.shift();
      if (err) return Promise.reject(err);
      return Promise.resolve(`https://bit.ly/s${String(++n)}`);
    },
  };
  return { adapter, calls, failNext, keys };
}

const bitly = fakeBitly();
const t = createTestApp({ shorteners: { bitly: bitly.adapter } });
const plain = createTestApp();
const services = createPublishingServices(t.platform, {
  registry: t.networks.registry,
  shorteners: { bitly: bitly.adapter },
});
const deps: PublishDeps = {
  ...t.platform,
  registry: t.networks.registry,
  mediaUrls: services.mediaUrls,
  getCredentials: services.socialAccounts.getCredentials,
  markReauthRequired: services.socialAccounts.markReauthRequired,
  recomputeStatus: services.posts.recomputeStatus,
  shortenLinks: (workspaceId, targetId, text) =>
    services.shortLinks.shortenForTarget(workspaceId, targetId, text),
};
type Browser = Awaited<ReturnType<typeof t.signUp>>;

let owner: Browser;
let admin: Browser;
let contributor: Browser;
let viewer: Browser;
let ws = '';
let slug = '';
let fb = '';
let ig = '';
const base = () => `/api/v1/workspaces/${ws}`;
const code = (res: { body: unknown }) => ErrorEnvelope.safeParse(res.body).data?.error.code;

async function join(who: Browser, label: string, role: 'admin' | 'contributor' | 'viewer') {
  const inv = await owner.post(`${base()}/invitations`, { email: t.email(label), role });
  await who.post(`/api/v1/invitations/${(inv.body as { id: string }).id}/accept`);
}

/** Starts connecting as `who`; returns the state Bitly would send back. */
async function start(who: Browser) {
  const res = await who.post(`${base()}/shortener/connect/bitly`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const { authUrl } = StartConnectResponse.parse(res.body);
  const url = new URL(authUrl);
  expect(url.searchParams.get('redirect_uri')).toBe(
    new URL('/api/oauth/bitly/callback', t.config.appUrl).toString(),
  );
  return url.searchParams.get('state') ?? '';
}

/** Bitly sends the browser back; returns where we send it next. */
async function back(who: Browser, query: Record<string, string>) {
  const res = await who.get(`/api/oauth/bitly/callback?${new URLSearchParams(query).toString()}`);
  expect(res.status).toBe(303);
  expect(res.headers['cache-control']).toBe('no-store');
  return new URL(String(res.headers.location));
}

async function connect(who: Browser = owner, bitlyLogin = 'priya') {
  const state = await start(who);
  return back(who, { state, code: bitlyLogin });
}

const shortener = async () =>
  GetShortenerResponse.parse((await owner.get(`${base()}/shortener`)).body);

beforeAll(async () => {
  owner = await t.signUp('sl-owner');
  admin = await t.signUp('sl-admin');
  contributor = await t.signUp('sl-contrib');
  viewer = await t.signUp('sl-viewer');
  const res = await owner.post('/api/v1/workspaces', {
    name: t.workspaceName('SL'),
    timezone: 'UTC',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const created = res.body as { id: string; slug: string };
  ws = created.id;
  slug = created.slug;
  await join(admin, 'sl-admin', 'admin');
  await join(contributor, 'sl-contrib', 'contributor');
  await join(viewer, 'sl-viewer', 'viewer');
  const login = await t.db.client.socialConnection.create({
    data: {
      workspaceId: ws,
      provider: 'facebook',
      externalUserId: `fb-sl-${ws}`,
      displayName: 'Priya',
      accessTokenEnc: t.platform.crypto.encrypt('user-token'),
    },
  });
  const account = (network: 'facebook_page' | 'instagram', externalId: string) =>
    t.db.client.socialAccount.create({
      data: {
        workspaceId: ws,
        connectionId: login.id,
        network,
        externalId,
        displayName: network,
        assetTokenEnc: t.platform.crypto.encrypt(`page-token-${externalId}`),
        meta: network === 'instagram' ? { via: 'facebook', pageId: '101' } : {},
      },
    });
  fb = (await account('facebook_page', `sl-101-${ws}`)).id;
  ig = (await account('instagram', `sl-ig-${ws}`)).id;
});

beforeEach(() => {
  bitly.calls.length = 0;
  bitly.failNext.length = 0;
  t.networks.published.length = 0;
});

afterAll(async () => {
  await t.db.client.socialConnection.deleteMany({ where: { workspaceId: ws } }).catch(() => null);
  await t.cleanup();
  await plain.cleanup();
});

describe('connecting Bitly', () => {
  it('says whether this server can connect one, before anything is connected', async () => {
    expect(await shortener()).toEqual({ available: true, shortener: null });

    const someone = await plain.signUp('sl-plain');
    const other = (
      await someone.post('/api/v1/workspaces', { name: plain.workspaceName('SL'), timezone: 'UTC' })
    ).body as { id: string };
    const res = await someone.get(`/api/v1/workspaces/${other.id}/shortener`);
    expect(res.body).toEqual({ available: false, shortener: null });
    const connect = await someone.post(`/api/v1/workspaces/${other.id}/shortener/connect/bitly`);
    expect([connect.status, code(connect)]).toEqual([404, 'SHORTENER_NOT_AVAILABLE']);
  });

  it('says so, before anyone leaves for Bitly, when Bitly refuses this server’s keys', async () => {
    bitly.keys.ok = false;
    try {
      const res = await owner.post(`${base()}/shortener/connect/bitly`);
      expect([res.status, code(res)]).toEqual([503, 'SHORTENER_KEYS_INVALID']);
      expect(res.body).not.toHaveProperty('authUrl');
    } finally {
      bitly.keys.ok = true;
    }
  });

  it('only lets people who connect accounts start it', async () => {
    for (const who of [contributor, viewer]) {
      const res = await who.post(`${base()}/shortener/connect/bitly`);
      expect(res.status).toBe(403);
    }
  });

  it('connects through the callback and lands on the shortener tab', async () => {
    const landed = await connect(owner, 'priya');
    expect(landed.pathname).toBe(`/w/${slug}/accounts/shortener`);
    expect(landed.searchParams.get('result')).toBe('connected');

    const { shortener: s } = await shortener();
    expect(Shortener.parse(s)).toMatchObject({
      provider: 'bitly',
      accountName: 'priya',
      domain: 'bit.ly',
      autoShorten: false,
      connectedBy: { id: owner.userId, name: 'sl-owner' },
    });
    const row = await t.db.client.shortenerConnection.findUniqueOrThrow({
      where: { workspaceId: ws },
    });
    // Stored encrypted, never as is.
    expect(row.tokenEnc).not.toContain('token-priya');
    expect(t.platform.crypto.decrypt(row.tokenEnc)).toBe('token-priya');
    const audit = await t.db.client.auditLog.count({
      where: { workspaceId: ws, action: 'shortener.connected' },
    });
    expect(audit).toBe(1);
  });

  it('replaces the connection when connected again, keeping one per workspace', async () => {
    const landed = await connect(admin, 'team');
    expect(landed.searchParams.get('result')).toBe('reconnected');
    const { shortener: s } = await shortener();
    expect(s).toMatchObject({ accountName: 'team', connectedBy: { id: admin.userId } });
    expect(await t.db.client.shortenerConnection.count({ where: { workspaceId: ws } })).toBe(1);
    await connect(owner, 'priya');
  });

  it('refuses a used, unknown or someone else’s state', async () => {
    const state = await start(owner);
    expect((await back(owner, { state, code: 'priya' })).searchParams.get('result')).toBe(
      'reconnected',
    );
    // The same state again: it worked once.
    const replay = await back(owner, { state, code: 'priya' });
    expect(replay.searchParams.get('connectError')).toBe('OAUTH_STATE_INVALID');
    expect((await back(owner, { state: 'nope', code: 'x' })).searchParams.get('connectError')).toBe(
      'OAUTH_STATE_INVALID',
    );
    // Started by the owner, finished in the admin's browser.
    const theirs = await start(owner);
    const stolen = await back(admin, { state: theirs, code: 'mallory' });
    expect(stolen.searchParams.get('error')).toBe('OAUTH_STATE_INVALID');
    expect((await shortener()).shortener?.accountName).toBe('priya');
  });

  it('reports a cancelled or failed sign-in on the tab', async () => {
    const cancelled = await back(owner, { state: await start(owner), error: 'access_denied' });
    expect(cancelled.searchParams.get('error')).toBe('ACCESS_DENIED');
    const failed = await back(owner, { state: await start(owner), code: 'bad' });
    expect(failed.pathname).toBe(`/w/${slug}/accounts/shortener`);
    expect(failed.searchParams.get('error')).toBe('NETWORK_ERROR');
  });
});

describe('settings', () => {
  it('turns auto-shorten on and off, for people who manage accounts', async () => {
    const off = await contributor.send('PATCH', `${base()}/shortener`, { autoShorten: true });
    expect(off.status).toBe(403);
    const on = await owner.send('PATCH', `${base()}/shortener`, { autoShorten: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(Shortener.parse(on.body).autoShorten).toBe(true);
    expect((await shortener()).shortener?.autoShorten).toBe(true);
  });
});

describe('shortening on demand', () => {
  it('gives the same short link for the same address, asking Bitly once', async () => {
    const first = await contributor.post(`${base()}/shortlinks`, {
      url: 'https://priya.cafe/menu',
    });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const link = ShortLink.parse(first.body);
    expect(link).toMatchObject({ longUrl: 'https://priya.cafe/menu', provider: 'bitly' });
    const again = ShortLink.parse(
      (await owner.post(`${base()}/shortlinks`, { url: 'https://priya.cafe/menu' })).body,
    );
    expect(again).toEqual(link);
    expect(bitly.calls).toEqual(['https://priya.cafe/menu']);
  });

  it('is refused to viewers and checks the address', async () => {
    expect((await viewer.post(`${base()}/shortlinks`, { url: 'https://a.example/' })).status).toBe(
      403,
    );
    const bad = await owner.post(`${base()}/shortlinks`, { url: 'javascript:alert(1)' });
    expect(bad.status).toBe(400);
  });

  it('says when Bitly refuses the token, and when it fails', async () => {
    bitly.failNext.push(new ProviderError({ kind: 'auth', message: 'FORBIDDEN', status: 403 }));
    const reauth = await owner.post(`${base()}/shortlinks`, { url: 'https://a.example/1' });
    expect([reauth.status, code(reauth)]).toEqual([409, 'SHORTENER_REAUTH_REQUIRED']);

    bitly.failNext.push(new ProviderError({ kind: 'retryable', message: 'Bitly is down' }));
    const failed = await owner.post(`${base()}/shortlinks`, { url: 'https://a.example/2' });
    expect([failed.status, code(failed)]).toEqual([502, 'SHORTENER_FAILED']);
    // Nothing was saved for links that weren't shortened.
    expect(
      await t.db.client.shortLink.count({
        where: { workspaceId: ws, longUrl: { startsWith: 'https://a.example/' } },
      }),
    ).toBe(0);
  });
});

describe('auto-shorten at publish time', () => {
  async function queued(text: string, accounts: string[] = [fb], firstComment?: string) {
    const res = await owner.post(`${base()}/posts`, {
      text,
      targets: accounts.map((accountId) => ({ accountId })),
      ...(firstComment ? { firstComment } : {}),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const post = Post.parse(res.body);
    await t.db.client.postTarget.updateMany({
      where: { postId: post.id },
      data: { status: 'publishing' },
    });
    return post.targets.map((x) => x.id);
  }
  const run = (targetId: string) =>
    publishTarget(deps, { workspaceId: ws, targetId }, { isLast: true });
  const sent = () => t.networks.published.map((p) => p.input.text);

  it('gives each target its own short links, and reuses them on a retry', async () => {
    const [toFb, toIg] = await queued(
      'Autumn menu https://priya.cafe/autumn (book: https://priya.cafe/book). Old: https://bit.ly/old',
      [fb, ig],
    );
    if (!toFb || !toIg) throw new Error('targets missing');
    await run(toFb);
    await run(toIg);
    const [fbText, igText] = sent();
    expect(fbText).toMatch(
      /^Autumn menu https:\/\/bit\.ly\/s\d+ \(book: https:\/\/bit\.ly\/s\d+\)\. Old: https:\/\/bit\.ly\/old$/,
    );
    expect(igText).not.toEqual(fbText);
    // Two links per target; the bit.ly link was already short.
    expect(bitly.calls).toHaveLength(4);
    const links = await t.db.client.shortLink.findMany({ where: { postTargetId: toFb } });
    expect(links.map((l) => l.longUrl).sort()).toEqual([
      'https://priya.cafe/autumn',
      'https://priya.cafe/book',
    ]);
  });

  it('publishes the original link with a warning when Bitly fails', async () => {
    const [target] = await queued('Book https://priya.cafe/fail-1 now');
    if (!target) throw new Error('target missing');
    bitly.failNext.push(new ProviderError({ kind: 'retryable', message: 'Bitly is down' }));
    await run(target);
    expect(sent()).toEqual(['Book https://priya.cafe/fail-1 now']);
    const row = await t.db.client.postTarget.findUniqueOrThrow({ where: { id: target } });
    expect(row.status).toBe('published');
    const attempt = await t.db.client.publishAttempt.findFirstOrThrow({
      where: { postTargetId: target },
    });
    expect(attempt.message).toContain('https://priya.cafe/fail-1 was not shortened: Bitly is down');
  });

  it('stops asking after Bitly refuses the token, and still publishes', async () => {
    const [target] = await queued('A https://priya.cafe/x1 B https://priya.cafe/x2');
    if (!target) throw new Error('target missing');
    bitly.failNext.push(new ProviderError({ kind: 'auth', message: 'FORBIDDEN' }));
    await run(target);
    expect(sent()).toEqual(['A https://priya.cafe/x1 B https://priya.cafe/x2']);
    expect(bitly.calls).toEqual(['https://priya.cafe/x1']);
    const attempt = await t.db.client.publishAttempt.findFirstOrThrow({
      where: { postTargetId: target },
    });
    expect(attempt.message).toContain('connect priya again');
  });

  it('leaves links alone when auto-shorten is off, or after disconnecting', async () => {
    await owner.send('PATCH', `${base()}/shortener`, { autoShorten: false });
    const [off] = await queued('Off https://priya.cafe/off');
    if (!off) throw new Error('target missing');
    await run(off);

    const del = await admin.send('DELETE', `${base()}/shortener`);
    expect(del.status).toBe(204);
    expect((await shortener()).shortener).toBeNull();
    const [gone] = await queued('Gone https://priya.cafe/gone');
    if (!gone) throw new Error('target missing');
    await run(gone);

    expect(sent()).toEqual(['Off https://priya.cafe/off', 'Gone https://priya.cafe/gone']);
    expect(bitly.calls).toEqual([]);
    // Links already shortened stay.
    expect(await t.db.client.shortLink.count({ where: { workspaceId: ws } })).toBeGreaterThan(0);
  });

  it('needs a connection to shorten or change settings', async () => {
    const shorten = await owner.post(`${base()}/shortlinks`, { url: 'https://priya.cafe/' });
    expect([shorten.status, code(shorten)]).toEqual([409, 'SHORTENER_NOT_CONNECTED']);
    const patch = await owner.send('PATCH', `${base()}/shortener`, { autoShorten: true });
    expect([patch.status, code(patch)]).toEqual([409, 'SHORTENER_NOT_CONNECTED']);
    // Disconnecting again is fine.
    expect((await owner.send('DELETE', `${base()}/shortener`)).status).toBe(204);
  });
});
