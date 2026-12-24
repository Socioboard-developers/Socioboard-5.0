// Test helpers: render the real app (routes, guards, providers) at a URL, against a fake server.
import { ThemeProvider } from '@socioboard/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';
import { vi } from 'vitest';

import '../lib/i18n';
import { createQueryClient } from '../lib/query';
import { routeTree } from '../routeTree.gen';

export function renderApp(path: string) {
  const queryClient = createQueryClient();
  // Keep the app's own caching (staleTime) so tests see what users see; only skip retries.
  const defaults = queryClient.getDefaultOptions();
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } });
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createRouter({ routeTree, context: { queryClient }, history });
  const view = render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { router, history, queryClient, unmount: view.unmount };
}

type Reply = [status: number, body?: unknown];
/** Answers a request; may answer later (a Promise), to test what happens meanwhile. */
export type Handler = (request: { body: unknown; url: URL }) => Reply | Promise<Reply>;

/**
 * Fakes the server by "METHOD /path". Unhandled requests fail the test with a clear message.
 * Returns the calls made, for asserting on what was sent.
 */
const NO_NOTIFICATIONS: Reply = [200, { items: [], nextCursor: null, unreadCount: 0 }];
const NO_GROUPS: Reply = [200, { items: [] }];
const NO_REVIEWS: Reply = [200, { items: [], nextCursor: null }];
const NO_ITEMS: Reply = [200, { items: [] }];
const NO_SHORTENER: Reply = [200, { available: false, shortener: null }];

export function mockServer(handlers: Record<string, Handler | Reply>) {
  const calls: { key: string; search: string; body: unknown; headers: Record<string, string> }[] =
    [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url, 'http://localhost');
    const key = `${request.method} ${url.pathname}`;
    const text = await request.text();
    // JSON for API calls; raw text for anything else (a file PUT to storage).
    let body: unknown = text || undefined;
    try {
      if (text) body = JSON.parse(text);
    } catch {
      // keep the raw text
    }
    // Header names are case-insensitive; stored lowercased, as servers see them.
    const headers = Object.fromEntries(
      [...request.headers.entries()].map(([name, value]) => [name.toLowerCase(), value]),
    );
    calls.push({ key, search: url.search, body, headers });
    // The app shell's bell asks on every page, the composer for account groups and the link
    // shortener, and a post's page for its comments; tests that don't care get empty lists.
    const handler =
      handlers[key] ??
      (key === 'GET /api/v1/notifications'
        ? NO_NOTIFICATIONS
        : /^GET \/api\/v1\/workspaces\/[^/]+\/account-groups$/.test(key)
          ? NO_GROUPS
          : /^GET \/api\/v1\/workspaces\/[^/]+\/shortener$/.test(key)
            ? NO_SHORTENER
            : // The sidebar counts posts waiting for review, for people who approve them.
              /^GET \/api\/v1\/workspaces\/[^/]+\/reviews$/.test(key)
              ? NO_REVIEWS
              : // A post's comments and who can be mentioned, on its page and the review panel.
                /^GET \/api\/v1\/workspaces\/[^/]+\/posts\/[^/]+\/(comments|mentionable)$/.test(key)
                ? NO_ITEMS
                : // A post's tasks, on its page.
                  /^GET \/api\/v1\/workspaces\/[^/]+\/tasks$/.test(key) &&
                    url.searchParams.has('postId')
                  ? NO_REVIEWS
                  : undefined);
    if (!handler) throw new Error(`Unexpected request in test: ${key}`);
    const [status, reply] = typeof handler === 'function' ? await handler({ body, url }) : handler;
    return new Response(reply === undefined ? null : JSON.stringify(reply), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return calls;
}

export const signedOut: Record<string, Reply> = {
  'GET /api/v1/me': [401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }],
  'GET /api/v1/auth/options': [200, { socialProviders: [], emailVerificationRequired: true }],
};

export const meWith = (overrides: {
  emailVerified?: boolean;
  timezone?: string | null;
  memberships?: {
    workspace: { id: string; name: string; slug: string; logoUrl: null; timezone: string };
    role: string;
  }[];
  activeWorkspaceId?: string | null;
}) => ({
  user: {
    id: '01a0d816-827a-74d6-a46e-409c7db36f92',
    email: 'priya@halden.test',
    emailVerified: overrides.emailVerified ?? true,
    name: 'Priya Raman',
    avatarUrl: null,
    timezone: overrides.timezone ?? null,
    locale: 'en',
    twoFactorEnabled: false,
    isPlatformAdmin: false,
    createdAt: '2026-09-28T10:00:00.000Z',
  },
  memberships: overrides.memberships ?? [],
  activeWorkspaceId: overrides.activeWorkspaceId ?? null,
});

export const halden = {
  workspace: {
    id: '01a0d816-827a-74d6-a46e-409c7db36f93',
    name: 'Halden Coffee',
    slug: 'halden',
    logoUrl: null,
    timezone: 'UTC',
  },
  role: 'owner',
};
