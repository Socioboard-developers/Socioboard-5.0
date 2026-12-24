import { kindFromStatus, ProviderError } from '../errors';
import { createHttpClient, type HttpClient, type HttpResponse, type ProviderLogger } from '../http';
import type { LinkShortener, ShortenerAccount } from './types';

// Bitly's API v4 (docs/backend/modules/shortlinks.md). People connect their own Bitly account
// through our OAuth app; Bitly's tokens don't expire, so there is no refresh step.

export const BITLY_API = 'https://api-ssl.bitly.com';
export const BITLY_AUTH_URL = 'https://bitly.com/oauth/authorize';
/** Every account can shorten on bit.ly; a paid account may have its own domains too. */
export const BITLY_DEFAULT_DOMAIN = 'bit.ly';
/** What Bitly's token endpoint answers (400) for a client ID or secret it doesn't know. */
const BAD_KEYS = new Set(['INVALID_CLIENT_ID', 'INVALID_CLIENT_SECRET']);

export interface BitlyConfig {
  clientId: string;
  clientSecret: string;
  fetch?: typeof fetch;
  logger?: ProviderLogger;
  /** Tests pass a client directly. */
  http?: HttpClient;
}

interface TokenAnswer {
  access_token?: string;
  login?: string;
  error?: string;
  error_description?: string;
}

interface UserAnswer {
  login?: string;
  name?: string;
  default_group_guid?: string;
}

interface GroupAnswer {
  /** Branded short domains the group can use. */
  bsds?: string[];
}

interface ShortenAnswer {
  link?: string;
  long_url?: string;
}

interface ErrorAnswer {
  message?: string;
  description?: string;
  error?: string;
}

/** Bitly's error as a ProviderError: 401/403 mean the token was refused (connect again). */
export function bitlyError(res: HttpResponse, doing: string): ProviderError {
  const body = (typeof res.body === 'object' && res.body !== null ? res.body : {}) as ErrorAnswer;
  const code = body.message ?? body.error ?? null;
  const detail = body.description ?? code ?? `HTTP ${String(res.status)}`;
  return new ProviderError({
    kind: res.status === 403 ? 'auth' : kindFromStatus(res.status),
    message: `Bitly refused ${doing}: ${detail}`,
    networkCode: code,
    status: res.status,
  });
}

export function createBitlyShortener(config: BitlyConfig): LinkShortener {
  const http =
    config.http ??
    createHttpClient({
      name: 'bitly',
      timeoutMs: 15_000,
      ...(config.fetch ? { fetch: config.fetch } : {}),
      ...(config.logger ? { logger: config.logger } : {}),
    });
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  return {
    id: 'bitly',

    getAuthUrl({ state, redirectUri }) {
      const url = new URL(BITLY_AUTH_URL);
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('state', state);
      return url.toString();
    },

    async checkKeys({ redirectUri }) {
      // A made-up code: Bitly checks the client ID and secret first, so INVALID_CODE means
      // they're fine. (Bitly's own sign-in page shows only raw JSON for a wrong client ID.)
      try {
        const res = await http.request<ErrorAnswer>({
          method: 'POST',
          url: `${BITLY_API}/oauth/access_token`,
          form: {
            client_id: config.clientId,
            client_secret: config.clientSecret,
            code: 'socioboard-key-check',
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          },
        });
        return !(res.status === 400 && BAD_KEYS.has(res.body.message ?? ''));
      } catch {
        // Bitly didn't answer: let the sign-in go ahead rather than block on a hiccup.
        return true;
      }
    },

    async exchangeCode({ code, redirectUri }) {
      const res = await http.request<TokenAnswer>({
        method: 'POST',
        url: `${BITLY_API}/oauth/access_token`,
        form: {
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        },
      });
      // Bitly answers 200 with an error field for a bad or used code.
      if (!res.ok || !res.body.access_token) {
        const err = bitlyError(res, 'the sign-in');
        throw res.status < 500
          ? new ProviderError({
              kind: 'auth',
              message: res.body.error_description ?? err.message,
              networkCode: res.body.error ?? err.networkCode,
              status: res.status,
            })
          : err;
      }
      return res.body.access_token;
    },

    async getAccount(token): Promise<ShortenerAccount> {
      const user = await http.request<UserAnswer>({
        url: `${BITLY_API}/v4/user`,
        headers: bearer(token),
      });
      if (!user.ok || !user.body.login) throw bitlyError(user, 'reading the account');
      const groupGuid = user.body.default_group_guid ?? null;
      let domain = BITLY_DEFAULT_DOMAIN;
      if (groupGuid) {
        const group = await http.request<GroupAnswer>({
          url: `${BITLY_API}/v4/groups/${encodeURIComponent(groupGuid)}`,
          headers: bearer(token),
        });
        // The account's own domain when it has one; bit.ly otherwise (or if this call fails).
        if (group.ok && group.body.bsds?.[0]) domain = group.body.bsds[0];
      }
      return { accountName: user.body.login, domain, groupGuid };
    },

    async shorten({ token, longUrl, domain, groupGuid }) {
      const res = await http.request<ShortenAnswer>({
        method: 'POST',
        url: `${BITLY_API}/v4/shorten`,
        headers: bearer(token),
        json: { long_url: longUrl, domain, ...(groupGuid ? { group_guid: groupGuid } : {}) },
      });
      if (!res.ok || !res.body.link) throw bitlyError(res, 'to shorten the link');
      return res.body.link;
    },
  };
}
