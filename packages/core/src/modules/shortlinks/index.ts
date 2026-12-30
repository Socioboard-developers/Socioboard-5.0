// Public surface of the shortlinks module (docs/backend/modules/shortlinks.md).
export type { ShortenerEvents } from './events';
export { createShortenerCallbackRouter, registerShortLinkRoutes } from './routes';
export {
  createShortLinkService,
  findLinks,
  type ShortLinkService,
  type ShortLinkServiceDeps,
} from './service';
export { createShorteners } from './shorteners';
