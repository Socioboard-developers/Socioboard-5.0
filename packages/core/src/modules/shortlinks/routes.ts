import { shortlinkRoutes as r } from '@socioboard/contracts';
import { Router } from 'express';

import type { ApiRouter } from '../../platform';
import type { ShortLinkService } from './service';

/** Mounts the shortener and shortlink routes (contracts: shortlinkRoutes). */
export function registerShortLinkRoutes(api: ApiRouter, shortlinks: ShortLinkService) {
  api.route(r.getShortener, ({ member }) => shortlinks.get(member));
  api.route(r.connectShortener, ({ auth, member, params }) =>
    shortlinks.startConnect(auth, member, params.provider),
  );
  api.route(r.updateShortener, ({ auth, member, body }) =>
    shortlinks.update(auth, member, body.autoShorten),
  );
  api.route(r.disconnectShortener, ({ auth, member }) => shortlinks.disconnect(auth, member));
  api.route(r.shortenLink, ({ member, body }) => shortlinks.shorten(member, body.url));
}

/**
 * `GET /api/oauth/bitly/callback`: where Bitly sends the browser after sign-in. Mounted before the
 * social logins' `/api/oauth/:provider/callback`, behind the same session middleware.
 */
export function createShortenerCallbackRouter(shortlinks: ShortLinkService): Router {
  const router = Router();
  router.get('/api/oauth/bitly/callback', async (req, res) => {
    const target = await shortlinks.handleCallback('bitly', req.query, res.locals.auth ?? null);
    // The URL carried a one-time code: don't cache it or pass it on as a referrer.
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    res.redirect(303, target);
  });
  return router;
}
