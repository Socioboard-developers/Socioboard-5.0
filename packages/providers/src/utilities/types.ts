// Link shorteners (docs/backend/modules/shortlinks.md): not social networks, so they sit beside the
// registry rather than in it. Bitly first; another shortener implements the same interface.

export interface ShortenerAccount {
  /** The account as the shortener names it (a Bitly login). */
  accountName: string;
  /** Where its short links are made (bit.ly, or the account's own domain). */
  domain: string;
  /** Bitly's group the links belong to; null for shorteners without groups. */
  groupGuid: string | null;
}

export interface LinkShortener {
  id: 'bitly';
  getAuthUrl(input: { state: string; redirectUri: string }): string;
  /**
   * Whether the shortener accepts this server's client ID and secret, asked before anyone is sent
   * to sign in. `false` only when it says they're wrong; any other answer, or none, is `true`.
   */
  checkKeys(input: { redirectUri: string }): Promise<boolean>;
  /** The access token for the code the callback received. Throws `auth` for a refused code. */
  exchangeCode(input: { code: string; redirectUri: string }): Promise<string>;
  getAccount(token: string): Promise<ShortenerAccount>;
  /**
   * The short URL for `longUrl`. Throws a ProviderError: `auth` when the token was refused
   * (connect again), else `rate_limited`, `content` or `retryable`.
   */
  shorten(input: {
    token: string;
    longUrl: string;
    domain: string;
    groupGuid: string | null;
  }): Promise<string>;
}
