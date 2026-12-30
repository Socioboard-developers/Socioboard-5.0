import type { ShortenerProvider } from '@socioboard/contracts';
import { createBitlyShortener, type LinkShortener } from '@socioboard/providers';

import type { Config, Logger } from '../../platform';

/** The shorteners this server has keys for (BITLY_CLIENT_ID and BITLY_CLIENT_SECRET). */
export function createShorteners(
  config: Config,
  logger: Logger,
): Partial<Record<ShortenerProvider, LinkShortener>> {
  const { bitly } = config.shorteners;
  return bitly ? { bitly: createBitlyShortener({ ...bitly, logger }) } : {};
}
