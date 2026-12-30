// The API's composition root: platform + modules + request pipeline, in one place. apps/api runs
// it; integration tests build the same app, so they exercise the real wiring.
import { apiRoutes, type RouteDefinition, type ShortenerProvider } from '@socioboard/contracts';
import type { LinkShortener, Registry } from '@socioboard/providers';
import type { Server as HttpServer } from 'node:http';

import express, { type Express } from 'express';

import {
  createAdminService,
  createBullBoardRouter,
  createQueueCounts,
  registerAdminRoutes,
} from './modules/admin';
import {
  createAuditLog,
  createAuditViewService,
  registerAuditListeners,
  registerAuditRoutes,
} from './modules/audit';
import {
  createAuthModule,
  createMeService,
  createPlatformAdminGuard,
  createWorkspaceAuthPort,
  registerAuthRoutes,
  type AuthModule,
} from './modules/auth';
import {
  createMediaService,
  createPublicMediaRouter,
  mediaProcessQueue,
  registerMediaRoutes,
} from './modules/media';
import { createPublishingServices } from './domain';
import {
  createNotifications,
  registerNotificationListeners,
  registerNotificationRoutes,
} from './modules/notifications';
import {
  createApprovalService,
  createCommentService,
  registerApprovalRoutes,
} from './modules/approvals';
import { createTaskService, registerTaskRoutes } from './modules/tasks';
import { registerPostRoutes } from './modules/posts';
import { registerSchedulingRoutes } from './modules/scheduling';
import { createShortenerCallbackRouter, registerShortLinkRoutes } from './modules/shortlinks';
import {
  createAccountGroupService,
  createOAuthCallbackRouter,
  registerSocialAccountRoutes,
} from './modules/social-accounts';
import {
  createMembershipLookup,
  createWorkspaceService,
  registerWorkspaceRoutes,
} from './modules/workspaces';
import {
  CLIENT_ERRORS_PER_MIN,
  createApiRouter,
  createErrorHandler,
  createRealtimeServer,
  typedEvents,
  createHealth,
  createStorageUploadRouter,
  notFoundHandler,
  originCheck,
  rateLimit,
  registerClientErrorRoutes,
  requestContext,
  requestId,
  requestLogger,
  session,
  STORAGE_UPLOAD_PATH,
  traceRequests,
  unauthorized,
  type ApiRouter,
  type Health,
  type Platform,
  type RealtimeServer,
} from './platform';
import type { WorkspaceEvents } from './modules/workspaces';

export interface ApiAppOptions {
  /** Defaults to "the server can send email" (SMTP configured). */
  requireVerifiedEmail?: boolean;
  /** Extra routes mounted before the 404 and error handlers (e.g. dev-only API docs). */
  extend?: (app: Express) => void;
  /** Network adapters; defaults to those configured in the environment (tests pass fakes). */
  registry?: Registry;
  /** Link shorteners; default to those configured in the environment (tests pass fakes). */
  shorteners?: Partial<Record<ShortenerProvider, LinkShortener>>;
}

export interface ApiApp {
  app: Express;
  api: ApiRouter;
  authModule: AuthModule;
  /** Health endpoints; the entrypoint marks it shutting down before closing the server. */
  health: Health;
  /** Contract routes that have no handler yet (should be empty). */
  missingRoutes: RouteDefinition[];
  /** Starts live updates (Socket.IO at REALTIME_PATH) on the API's HTTP server. */
  attachRealtime: (server: HttpServer) => RealtimeServer;
}

export function createApiApp(platform: Platform, options: ApiAppOptions = {}): ApiApp {
  const { config, logger } = platform;

  // Audit first, so it hears every event the modules emit.
  const audit = createAuditLog(platform);
  registerAuditListeners(platform.events, audit, logger);
  // Notifications: events emitted here (e.g. a login refused while listing its Pages) notify too.
  const notifications = createNotifications(platform).service;
  registerNotificationListeners(platform.events, notifications, platform.db, logger);

  const authModule = createAuthModule(platform);
  // Verification can only be required when the server can send the email.
  const requireVerifiedEmail = options.requireVerifiedEmail ?? Boolean(config.mail.smtpUrl);
  const lookupMembership = createMembershipLookup(platform.db);
  // Platform admins with 2FA verified in this session (admin.md, Access): the admin routes and
  // Bull Board.
  const platformAdminGuard = createPlatformAdminGuard(platform);
  const api = createApiRouter({ lookupMembership, platformAdminGuard });
  registerAuthRoutes(
    api,
    createMeService({
      auth: authModule.auth,
      db: platform.db,
      storage: platform.storage,
      lookupMembership,
      clock: platform.clock,
      logger,
    }),
    {
      socialProviders: [
        ...(config.auth.google ? (['google'] as const) : []),
        ...(config.auth.microsoft ? (['microsoft'] as const) : []),
      ],
      emailVerificationRequired: requireVerifiedEmail,
    },
  );
  registerWorkspaceRoutes(
    api,
    createWorkspaceService({
      db: platform.db,
      authPort: createWorkspaceAuthPort(authModule.auth),
      storage: platform.storage,
      mailer: platform.mailer,
      events: platform.events,
      clock: platform.clock,
      logger,
      appUrl: config.appUrl,
      requireVerifiedEmail,
    }),
  );
  const mediaProcess = mediaProcessQueue({ ...platform, tools: config.media });
  registerMediaRoutes(
    api,
    createMediaService({
      db: platform.db,
      storage: platform.storage,
      clock: platform.clock,
      logger,
      events: platform.events,
      // One job per asset: completing the same upload twice can't queue it twice.
      enqueueProcessing: async (assetId) => {
        await platform.queues
          .get(mediaProcess)
          .add('process', { assetId }, { jobId: `media-${assetId}` });
      },
    }),
  );

  const publishing = createPublishingServices(platform, {
    registry: options.registry,
    shorteners: options.shorteners,
  });
  const {
    socialAccounts,
    shortLinks,
    posts,
    scheduling,
    queueSlots,
    calendar,
    recurrence,
    mediaUrls,
  } = publishing;
  registerSocialAccountRoutes(
    api,
    socialAccounts,
    createAccountGroupService({ db: platform.db, events: platform.events }),
  );
  registerShortLinkRoutes(api, shortLinks);
  registerPostRoutes(api, posts);
  registerSchedulingRoutes(api, scheduling, queueSlots, recurrence, calendar);
  registerApprovalRoutes(
    api,
    createApprovalService({
      db: platform.db,
      storage: platform.storage,
      events: platform.events,
      posts,
      scheduling,
    }),
    createCommentService({
      db: platform.db,
      clock: platform.clock,
      storage: platform.storage,
      realtime: platform.realtime,
      events: platform.events,
      posts,
    }),
  );
  registerTaskRoutes(
    api,
    createTaskService({
      db: platform.db,
      clock: platform.clock,
      storage: platform.storage,
      realtime: platform.realtime,
      events: platform.events,
      posts,
    }),
  );
  registerNotificationRoutes(api, notifications);
  registerAuditRoutes(api, createAuditViewService(platform));
  registerClientErrorRoutes(api, logger);
  registerAdminRoutes(
    api,
    createAdminService({
      db: platform.db,
      kv: platform.kv,
      clock: platform.clock,
      audit,
      queueCounts: createQueueCounts(platform.queues),
      enqueuePublish: (job) => publishing.enqueuePublish([job]),
      dropScheduledJobs: (jobs) => publishing.dropScheduledJobs(jobs),
      recomputeStatus: posts.recomputeStatus,
    }),
  );

  const app = express();
  app.disable('x-powered-by');
  // One rule for the client IP, used by every rate limit (ours and Better Auth's): TRUST_PROXY.
  app.set('trust proxy', config.api.trustedProxies);

  // Telemetry on: a span per request, around everything else (docs/infra.md#observability).
  if (config.telemetry.enabled) app.use(traceRequests());
  // Global pipeline (docs/backend/README.md#middleware-chain).
  app.use('/api', requestId, requestContext, requestLogger(logger));
  // Better Auth reads the raw body and has its own rate limits, so it comes before the JSON parser.
  app.use(authModule.router);
  // Uploads through the API (NAS storage): the body is the file, so before the JSON parser.
  if (platform.storage?.acceptUpload) {
    app.use(
      STORAGE_UPLOAD_PATH,
      rateLimit({ kv: platform.kv, name: 'storage-upload', windowSec: 60, max: 600 }),
    );
    app.use(createStorageUploadRouter(platform.storage, logger));
  }
  app.use(express.json({ limit: '1mb' }));
  app.use(
    '/api/v1',
    originCheck(config.appUrl),
    rateLimit({ kv: platform.kv, name: 'api', windowSec: 60, max: config.api.rateLimitPerMin }),
    session(authModule.resolveSession),
  );
  // The admin console: same pipeline, outside the versioned API.
  app.use(
    '/api/admin',
    originCheck(config.appUrl),
    rateLimit({ kv: platform.kv, name: 'admin', windowSec: 60, max: config.api.rateLimitPerMin }),
    session(authModule.resolveSession),
  );
  // Browser errors: a tighter limit than the API's, since anyone can send them.
  app.use(
    '/api/v1/client-errors',
    rateLimit({
      kv: platform.kv,
      name: 'client-errors',
      windowSec: 60,
      max: CLIENT_ERRORS_PER_MIN,
    }),
  );
  app.use(api.router);
  app.use(
    createBullBoardRouter(platform.queues, (_req, res, next) => {
      const auth = res.locals.auth;
      if (!auth) {
        next(unauthorized());
        return;
      }
      platformAdminGuard(auth).then(() => {
        next();
      }, next);
    }),
  );
  // Network sign-in comes back here (a browser redirect, not a JSON call): session, not origin check.
  app.use(
    '/api/oauth',
    rateLimit({ kv: platform.kv, name: 'oauth', windowSec: 60, max: 60 }),
    session(authModule.resolveSession),
  );
  // Bitly's callback first: the social logins' router takes any other /api/oauth/:provider.
  app.use(createShortenerCallbackRouter(shortLinks));
  app.use(createOAuthCallbackRouter(socialAccounts));

  // Media networks fetch themselves (media.<domain> points here); signed and expiring.
  app.use(
    '/public-media',
    rateLimit({ kv: platform.kv, name: 'public-media', windowSec: 60, max: 1200 }),
  );
  app.use(createPublicMediaRouter({ signer: mediaUrls, storage: platform.storage, logger }));

  const health = createHealth(platform);
  app.use(health.router);

  options.extend?.(app);
  app.use('/api', notFoundHandler);
  app.use(createErrorHandler(logger));

  const missingRoutes = Object.values(apiRoutes)
    .flatMap((m) => Object.values(m) as RouteDefinition[])
    .filter((r) => !api.mounted.has(r));

  function attachRealtime(server: HttpServer): RealtimeServer {
    const realtime = createRealtimeServer(server, {
      url: config.redis.url,
      prefix: platform.prefix,
      appUrl: config.appUrl,
      logger,
      async resolveUser(headers) {
        const { auth } = await authModule.resolveSession(headers);
        return auth ? { userId: auth.user.id } : null;
      },
      async workspacesOf(userId) {
        const rows = await platform.db.client.member.findMany({
          where: { userId, workspace: { deletedAt: null } },
          select: { workspaceId: true },
        });
        return rows.map((r) => r.workspaceId);
      },
    });
    // Rooms follow membership, on every socket the person has open.
    const workspaceEvents = typedEvents<WorkspaceEvents>(platform.events);
    workspaceEvents.on('workspace.created', (p) => {
      realtime.joinWorkspace(p.userId, p.workspaceId);
    });
    workspaceEvents.on('member.joined', (p) => {
      realtime.joinWorkspace(p.userId, p.workspaceId);
    });
    workspaceEvents.on('member.removed', (p) => {
      realtime.leaveWorkspace(p.removedUserId, p.workspaceId);
    });
    workspaceEvents.on('workspace.deleted', (p) => {
      realtime.closeWorkspace(p.workspaceId);
    });
    return realtime;
  }

  return { app, api, authModule, health, missingRoutes, attachRealtime };
}
