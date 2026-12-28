import { ShortenerConnectResult } from '@socioboard/contracts';
import { createFileRoute, redirect } from '@tanstack/react-router';

import { stringParam } from '../lib/route-guards';

/**
 * `/w/:slug/accounts/shortener`: where Bitly's sign-in comes back to (shortlinks contract), with
 * `?result=` or `?error=`. The shortener is a tab of the Accounts page, so this hands both on to it.
 */
export const Route = createFileRoute('/w/$slug/accounts/shortener')({
  beforeLoad: ({ params, search }) => {
    const raw = search as Record<string, unknown>;
    const result = ShortenerConnectResult.safeParse(raw.result);
    throw redirect({
      to: '/w/$slug/accounts',
      params: { slug: params.slug },
      search: {
        tab: 'shortener',
        shortenerResult: result.success ? result.data : undefined,
        shortenerError: stringParam(raw.error, 64),
      },
      replace: true,
    });
  },
});
