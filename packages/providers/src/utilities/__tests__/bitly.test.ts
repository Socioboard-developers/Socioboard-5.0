// The Bitly shortener (P3-B8) against recorded answers: sign-in, the account and its domain, and
// shortening, with each way Bitly says no.
import { describe, expect, it } from 'vitest';

import { isProviderError } from '../../errors';
import { replayFetch, type RecordedCall } from '../../testing/replay';
import { BITLY_API, createBitlyShortener } from '../bitly';

const callback = 'http://localhost:5173/api/oauth/bitly/callback';

function shortener(calls: RecordedCall[]) {
  const replay = replayFetch(calls);
  const adapter = createBitlyShortener({
    clientId: 'bitly-client',
    clientSecret: 'bitly-secret',
    fetch: replay.fetch,
  });
  return { adapter, replay };
}

async function failure(promise: Promise<unknown>) {
  const err = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!isProviderError(err)) throw new Error(`expected a ProviderError, got ${String(err)}`);
  return err;
}

describe('Bitly shortener', () => {
  it('sends people to Bitly to sign in, with our client, callback and state', () => {
    const { adapter } = shortener([]);
    const url = new URL(adapter.getAuthUrl({ state: 'state-1', redirectUri: callback }));
    expect(url.origin + url.pathname).toBe('https://bitly.com/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('bitly-client');
    expect(url.searchParams.get('redirect_uri')).toBe(callback);
    expect(url.searchParams.get('state')).toBe('state-1');
  });

  it('exchanges the code for a token', async () => {
    const { adapter, replay } = shortener([
      {
        method: 'POST',
        url: `${BITLY_API}/oauth/access_token`,
        body: {
          client_id: 'bitly-client',
          client_secret: 'bitly-secret',
          code: 'code-1',
          redirect_uri: callback,
        },
        status: 200,
        response: { access_token: 'bitly-token', login: 'priya' },
      },
    ]);
    await expect(adapter.exchangeCode({ code: 'code-1', redirectUri: callback })).resolves.toBe(
      'bitly-token',
    );
    expect(replay.mismatches).toEqual([]);
    expect(replay.remaining()).toEqual([]);
  });

  it('treats a refused code as a sign-in problem', async () => {
    const { adapter } = shortener([
      {
        method: 'POST',
        url: `${BITLY_API}/oauth/access_token`,
        status: 200,
        response: { error: 'invalid_grant', error_description: 'The code was already used' },
      },
    ]);
    const err = await failure(adapter.exchangeCode({ code: 'used', redirectUri: callback }));
    expect(err.kind).toBe('auth');
    expect(err.networkCode).toBe('invalid_grant');
  });

  it('checks our client ID and secret with Bitly before anyone signs in', async () => {
    const answer = (message: string) =>
      shortener([
        {
          method: 'POST',
          url: `${BITLY_API}/oauth/access_token`,
          body: {
            client_id: 'bitly-client',
            client_secret: 'bitly-secret',
            redirect_uri: callback,
          },
          status: 400,
          response: { message, resource: 'oauth', description: 'The value provided is invalid.' },
        },
      ]);
    // Bitly checks the keys before the code, so a made-up code's INVALID_CODE means they're fine.
    const fine = answer('INVALID_CODE');
    await expect(fine.adapter.checkKeys({ redirectUri: callback })).resolves.toBe(true);
    expect(fine.replay.mismatches).toEqual([]);
    for (const message of ['INVALID_CLIENT_ID', 'INVALID_CLIENT_SECRET']) {
      await expect(answer(message).adapter.checkKeys({ redirectUri: callback })).resolves.toBe(
        false,
      );
    }
  });

  it('lets the sign-in go ahead when Bitly doesn’t answer the key check', async () => {
    const adapter = createBitlyShortener({
      clientId: 'bitly-client',
      clientSecret: 'bitly-secret',
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expect(adapter.checkKeys({ redirectUri: callback })).resolves.toBe(true);
  });

  it('reads the account, using its own domain when it has one', async () => {
    const { adapter, replay } = shortener([
      {
        method: 'GET',
        url: `${BITLY_API}/v4/user`,
        requestHeaders: { authorization: 'Bearer bitly-token' },
        status: 200,
        response: { login: 'priya', name: 'Priya', default_group_guid: 'Bg1' },
      },
      {
        method: 'GET',
        url: `${BITLY_API}/v4/groups/Bg1`,
        status: 200,
        response: { guid: 'Bg1', bsds: ['go.priya.cafe'] },
      },
    ]);
    await expect(adapter.getAccount('bitly-token')).resolves.toEqual({
      accountName: 'priya',
      domain: 'go.priya.cafe',
      groupGuid: 'Bg1',
    });
    expect(replay.mismatches).toEqual([]);
  });

  it('falls back to bit.ly when the account has no domain of its own', async () => {
    const { adapter } = shortener([
      {
        method: 'GET',
        url: `${BITLY_API}/v4/user`,
        status: 200,
        response: { login: 'priya', default_group_guid: 'Bg1' },
      },
      { method: 'GET', url: `${BITLY_API}/v4/groups/Bg1`, status: 200, response: { bsds: [] } },
    ]);
    expect((await adapter.getAccount('bitly-token')).domain).toBe('bit.ly');
  });

  it('shortens a link on the connection domain and group', async () => {
    const { adapter, replay } = shortener([
      {
        method: 'POST',
        url: `${BITLY_API}/v4/shorten`,
        requestHeaders: { authorization: 'Bearer bitly-token' },
        body: {
          long_url: '"https://priya.cafe/menu?season=autumn"',
          domain: '"bit.ly"',
          group_guid: '"Bg1"',
        },
        status: 201,
        response: { link: 'https://bit.ly/3abcDEF', long_url: 'https://priya.cafe/menu' },
      },
    ]);
    await expect(
      adapter.shorten({
        token: 'bitly-token',
        longUrl: 'https://priya.cafe/menu?season=autumn',
        domain: 'bit.ly',
        groupGuid: 'Bg1',
      }),
    ).resolves.toBe('https://bit.ly/3abcDEF');
    expect(replay.mismatches).toEqual([]);
  });

  it.each([
    [403, { message: 'FORBIDDEN' }, 'auth'],
    [401, { message: 'INVALID_ACCESS_TOKEN' }, 'auth'],
    [429, { message: 'MONTHLY_ENCODE_LIMIT_REACHED' }, 'rate_limited'],
    [400, { message: 'INVALID_ARG_LONG_URL' }, 'content'],
    [503, { message: 'TEMPORARILY_UNAVAILABLE' }, 'retryable'],
  ] as const)('reads a %i answer as %s', async (status, response, kind) => {
    const { adapter } = shortener([
      { method: 'POST', url: `${BITLY_API}/v4/shorten`, status, response },
    ]);
    const err = await failure(
      adapter.shorten({
        token: 't',
        longUrl: 'https://example.com/',
        domain: 'bit.ly',
        groupGuid: null,
      }),
    );
    expect(err.kind).toBe(kind);
    expect(err.networkCode).toBe(response.message);
  });
});
