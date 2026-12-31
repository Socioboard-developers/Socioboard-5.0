import type { AuditEntry } from '@socioboard/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { halden, meWith, mockServer, renderApp, type Handler } from '../../../testing/render';

type Reply = [number, unknown];

const WID = halden.workspace.id;
const BASE = `/api/v1/workspaces/${WID}`;
const ME = '01a0d816-827a-74d6-a46e-409c7db36f92';
const NOW = Date.parse('2026-10-06T12:00:00.000Z');
const PRIYA = { id: ME, name: 'Priya Raman', avatarUrl: null };
const SAM = { id: '01a0d816-827a-74d6-a46e-409c7db36fa1', name: 'Sam Okafor', avatarUrl: null };
const POST = '01a0d816-827a-74d6-a46e-409c7db34001';

const member = (user: typeof PRIYA, role: string) => ({
  id: `m-${user.id}`,
  user: { ...user, email: `${user.name.split(' ')[0]?.toLowerCase() ?? ''}@halden.test` },
  role,
  accountIds: null,
  joinedAt: '2026-09-01T10:00:00.000Z',
});

const audit = (over: Partial<AuditEntry>): AuditEntry => ({
  id: '01a0d816-827a-74d6-a46e-409c7db3c001',
  action: 'post.approved',
  actor: { type: 'user', user: SAM },
  entity: { type: 'post', id: POST },
  diff: null,
  createdAt: '2026-10-06T09:00:00.000Z',
  ...over,
});

const ENTRIES = [
  audit({}),
  audit({
    id: '01a0d816-827a-74d6-a46e-409c7db3c002',
    action: 'member.role_changed',
    actor: { type: 'user', user: PRIYA },
    entity: { type: 'member', id: 'm-sam' },
    diff: { from: 'contributor', to: 'editor' },
    createdAt: '2026-10-05T16:00:00.000Z',
  }),
  audit({
    id: '01a0d816-827a-74d6-a46e-409c7db3c003',
    action: 'target.failed',
    actor: { type: 'system', user: null },
    entity: { type: 'post_target', id: 't1' },
    diff: { postId: POST, network: 'instagram', errorKind: 'rejected' },
    createdAt: '2026-10-01T08:00:00.000Z',
  }),
  audit({
    id: '01a0d816-827a-74d6-a46e-409c7db3c004',
    action: 'billing.something_new',
    entity: { type: 'billing', id: null },
    createdAt: '2026-10-01T07:00:00.000Z',
  }),
];

const base = (
  role = 'owner',
  log: Reply | Handler = [200, { items: ENTRIES, nextCursor: null }],
) => ({
  'GET /api/v1/auth/options': [
    200,
    { socialProviders: [], emailVerificationRequired: true },
  ] as Reply,
  'GET /api/v1/me': [
    200,
    meWith({ memberships: [{ ...halden, role }], activeWorkspaceId: WID }),
  ] as Reply,
  [`GET ${BASE}`]: [
    200,
    {
      ...halden.workspace,
      requireReviewForAll: false,
      createdAt: '2026-09-01T10:00:00.000Z',
      myRole: role,
    },
  ] as Reply,
  [`GET ${BASE}/members`]: [
    200,
    { items: [member(PRIYA, 'owner'), member(SAM, 'editor')] },
  ] as Reply,
  [`GET ${BASE}/invitations`]: [200, { items: [] }] as Reply,
  [`GET ${BASE}/audit`]: log,
});

const auditCalls = (calls: { key: string; search: string }[]) =>
  calls.filter((c) => c.key === `GET ${BASE}/audit`).map((c) => new URLSearchParams(c.search));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('settings: activity log', () => {
  it('lists who did what by day, in words, with what changed', async () => {
    mockServer(base());
    renderApp('/w/halden/settings/audit');
    const today = await screen.findByRole('region', { name: 'Today' });
    const approved = within(today).getByRole('link', { name: /Sam Okafor approved a post/ });
    expect(approved).toHaveAttribute('href', `/w/halden/posts/${POST}`);
    // The time on the workspace's clock.
    expect(within(today).getByText(/^0?9:00/)).toBeInTheDocument();

    const yesterday = screen.getByRole('region', { name: 'Yesterday' });
    expect(within(yesterday).getByText('You changed a member’s role')).toBeInTheDocument();
    expect(within(yesterday).getByText('Contributor → Editor')).toBeInTheDocument();
    // Nothing to open for a member change.
    expect(within(yesterday).queryByRole('link')).not.toBeInTheDocument();

    const older = screen.getByRole('region', { name: 'Oct 1, 2026' });
    // A delivery opens its post; the system reads as Socioboard.
    expect(
      within(older).getByRole('link', { name: /A post didn’t go out on Instagram/ }),
    ).toHaveAttribute('href', `/w/halden/posts/${POST}`);
    // An action this version has no words for still reads as a change.
    expect(within(older).getByText('Sam Okafor made a change')).toBeInTheDocument();
  });

  it('sends the filters from the URL, days on the workspace’s clock', async () => {
    const calls = mockServer(base());
    renderApp(`/w/halden/settings/audit?who=${SAM.id}&kind=team&from=2026-10-01&to=2026-10-03`);
    await screen.findByRole('region', { name: 'Today' });
    const asked = auditCalls(calls).at(-1);
    expect(asked?.get('actorId')).toBe(SAM.id);
    expect(asked?.getAll('action')).toEqual(['member', 'invitation']);
    expect(asked?.get('from')).toBe('2026-10-01T00:00:00.000Z');
    expect(asked?.get('to')).toBe('2026-10-04T00:00:00.000Z');
    expect(screen.getByLabelText('From')).toHaveValue('2026-10-01');
  });

  it('filters by kind of activity and clears the filters', async () => {
    const calls = mockServer(base());
    const u = userEvent.setup();
    const view = renderApp('/w/halden/settings/audit');
    await screen.findByRole('region', { name: 'Today' });
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();

    await u.click(screen.getByRole('combobox', { name: 'Activity' }));
    await u.click(await screen.findByRole('option', { name: 'Posts and publishing' }));
    await waitFor(() => {
      expect(auditCalls(calls).at(-1)?.getAll('action')).toEqual(['post', 'target']);
    });
    expect(view.history.location.search).toContain('kind=posts');

    await u.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(view.history.location.search).not.toContain('kind=');
    });
    expect(screen.getByRole('region', { name: 'Yesterday' })).toBeInTheDocument();
  });

  it('says when nothing matches the filters', async () => {
    mockServer(base('owner', [200, { items: [], nextCursor: null }]));
    renderApp('/w/halden/settings/audit?kind=support');
    expect(await screen.findByText('Nothing matches these filters')).toBeInTheDocument();
  });

  it('loads more as the list scrolls to its end', async () => {
    const observed: IntersectionObserverCallback[] = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          observed.push(callback);
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const calls = mockServer(
      base('owner', ({ url }) =>
        url.searchParams.get('cursor') === 'next'
          ? [200, { items: [ENTRIES[1]], nextCursor: null }]
          : [200, { items: [ENTRIES[0]], nextCursor: 'next' }],
      ),
    );
    renderApp('/w/halden/settings/audit');
    await screen.findByRole('region', { name: 'Today' });
    expect(screen.queryByRole('region', { name: 'Yesterday' })).not.toBeInTheDocument();
    observed.at(-1)?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(await screen.findByRole('region', { name: 'Yesterday' })).toBeInTheDocument();
    const asked = auditCalls(calls);
    expect(asked.every((q) => q.get('limit') === '25')).toBe(true);
    expect(asked.some((q) => q.get('cursor') === 'next')).toBe(true);
  });

  it('is only for owners and admins', async () => {
    mockServer(base('editor'));
    const view = renderApp('/w/halden/settings/audit');
    await waitFor(() => {
      expect(view.history.location.pathname).toBe('/w/halden/settings/members');
    });
    expect(screen.queryByRole('link', { name: 'Activity log' })).not.toBeInTheDocument();
  });

  it('shows the tab to owners', async () => {
    mockServer(base('owner'));
    renderApp('/w/halden/settings/members');
    expect(await screen.findByRole('link', { name: 'Activity log' })).toHaveAttribute(
      'href',
      '/w/halden/settings/audit',
    );
  });
});
