import { ConnectErrorCode, ShortenerConnectError } from '@socioboard/contracts';

import i18n from '../../lib/i18n';

/**
 * A connect's `?error=` / `?connectError=` code as a readable sentence. Anything unknown (an old
 * link, a hand-edited URL) reads as the network failing, never as raw text from the URL. With a
 * provider, its own wording wins where it has one (a Google account with no YouTube channel).
 */
export function connectErrorText(code: string, provider?: string): string {
  const parsed = ConnectErrorCode.safeParse(code);
  const known = parsed.success ? parsed.data : 'NETWORK_ERROR';
  const t = i18n.getFixedT(null, 'accounts');
  if (provider === 'youtube' && known === 'NOTHING_TO_CONNECT') {
    return t('connectError.byNetwork.youtube.NOTHING_TO_CONNECT');
  }
  return t(`connectError.${known}`);
}

/** The shortener sign-in's `?error=` code (P3-F4), read the same way. */
export function shortenerErrorText(code: string): string {
  const parsed = ShortenerConnectError.safeParse(code);
  const known = parsed.success ? parsed.data : 'NETWORK_ERROR';
  return i18n.getFixedT(null, 'accounts')(`shortener.error.${known}`);
}
