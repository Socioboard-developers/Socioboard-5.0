// Home (P4-F8): today's counts, what needs the reader (each with its button), what goes out next
// and free posting times, their tasks to tick off, quick actions and the workspace's recent
// activity; sections without anything hide, and what shows follows the reader's role.
import type {
  AuditEntry,
  CalendarEntry,
  Notification,
  Post,
  QueueSlots,
  ReviewItem,
  SocialAccount,
  Task,
} from '@socioboard/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { halden, meWith, mockServer, renderApp, type Handler } from '../../../testing/render';

const WID = halden.workspace.id;
const BASE = `/api/v1/workspaces/${WID}`;
const ME = '01a0d816-827a-74d6-a46e-409c7db36f92';
const MARCO = { id: '01a0d816-827a-74d6-a46e-409c7db36f95', name: 'Marco Alves', avatarUrl: null };
// 10:00 on a Monday in Halden's timezone (UTC).
const NOW = new Date('2026-10-05T10:00:00Z');
type Reply = [number, unknown];

const FB: SocialAccount = {
  id: '01a0d816-827a-74d6-a46e-409c7db31001',
  network: 'facebook_page',
  displayName: 'Halden Coffee',
  username: null,
  avatarUrl: null,
  status: 'active',
  connection: null,
  connectedBy: null,
  createdAt: '2026-09-28T10:00:00.000Z',
};
const IG: SocialAccount = {
  ...FB,
  id: '01a0d816-827a-74d6-a46e-409c7db31002',
  network: 'instagram',
  displayName: 'halden.coffee',
  status: 'reauth_required',
};

const entry = (over: Partial<CalendarEntry>): CalendarEntry => ({
  targetId: '01a0d816-827a-74d6-a46e-409c7db35001',
  postId: '01a0d816-827a-74d6-a46e-409c7db34001',
  account: FB,
  status: 'scheduled',
  at: '2026-10-05T15:30:00.000Z',
  text: 'Autumn menu is here',
  thumbnailUrl: null,
  mediaCount: 0,
  labelIds: [],
  recurring: false,
  permalink: null,
  lastError: null,
  ...over,
});

const post = (over: Partial<Post>): Post => ({
  id: '01a0d816-827a-74d6-a46e-409c7db34009',
  status: 'failed',
  text: 'Pumpkin spice is back',
  mediaIds: [],
  link: null,
  firstComment: null,
  labelIds: [],
  author: MARCO,
  targets: [],
  recurring: null,
  createdAt: '2026-10-04T08:00:00.000Z',
  updatedAt: '2026-10-04T08:00:00.000Z',
  ...over,
});

const review = (author: typeof MARCO, id: string): ReviewItem => ({
  post: post({ id, status: 'in_review', text: `Review me ${id.slice(-1)}` }),
  submittedBy: author,
  submittedAt: '2026-10-05T09:00:00.000Z',
  latest: {
    id: `01a0d816-827a-74d6-a46e-409c7db3800${id.slice(-1)}`,
    action: 'submitted',
    actor: author,
    note: null,
    createdAt: '2026-10-05T09:00:00.000Z',
  },
});

const mention = (workspace: { id: string; slug: string; name: string }, id: string) =>
  ({
    id,
    type: 'mentioned',
    workspace,
    title: 'Marco mentioned you',
    body: '',
    params: { actor: 'Marco Alves' },
    link: `/w/${workspace.slug}/posts/01a0d816-827a-74d6-a46e-409c7db34001`,
    readAt: null,
    createdAt: '2026-10-05T09:30:00.000Z',
  }) satisfies Notification;

const task: Task = {
  id: '01a0d816-827a-74d6-a46e-409c7db3a001',
  title: 'Write the caption',
  description: '',
  status: 'open',
  post: null,
  assignee: { id: ME, name: 'Priya Raman', avatarUrl: null },
  createdBy: MARCO,
  dueAt: '2026-10-04T17:00:00.000Z',
  completedAt: null,
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
};

const queue = (upcoming: QueueSlots['upcoming']): QueueSlots => ({
  timezone: 'UTC',
  slots: [{ weekday: 4, time: '09:00' }],
  upcoming,
});

const audit = (over: Partial<AuditEntry>): AuditEntry => ({
  id: '01a0d816-827a-74d6-a46e-409c7db3c001',
  action: 'post.approved',
  actor: { type: 'user', user: MARCO },
  entity: { type: 'post', id: '01a0d816-827a-74d6-a46e-409c7db34001' },
  diff: null,
  createdAt: '2026-10-05T09:00:00.000Z',
  ...over,
});

const page = (items: unknown[]) => [200, { items, nextCursor: null }] as Reply;

/** A busy workspace: something in every section. */
const busy = (role = 'owner'): Record<string, Reply | Handler> => ({
  'GET /api/v1/auth/options': [200, { socialProviders: [], emailVerificationRequired: true }],
  'GET /api/v1/me': [200, meWith({ memberships: [{ ...halden, role }], activeWorkspaceId: WID })],
  [`GET ${BASE}/accounts`]: [200, { items: [FB, IG] }],
  [`GET ${BASE}/posts`]: page([post({})]),
  [`GET ${BASE}/reviews`]: page([
    review(MARCO, '01a0d816-827a-74d6-a46e-409c7db34011'),
    review(
      { id: ME, name: 'Priya Raman', avatarUrl: null },
      '01a0d816-827a-74d6-a46e-409c7db34012',
    ),
  ]),
  'GET /api/v1/notifications': [
    200,
    {
      items: [
        mention(halden.workspace, '01a0d816-827a-74d6-a46e-409c7db3d001'),
        mention(
          { id: '01a0d816-827a-74d6-a46e-409c7db3e999', slug: 'other', name: 'Other' },
          '01a0d816-827a-74d6-a46e-409c7db3d002',
        ),
      ],
      nextCursor: null,
      unreadCount: 2,
    },
  ],
  [`GET ${BASE}/calendar`]: [
    200,
    {
      items: [
        entry({}),
        entry({
          targetId: '01a0d816-827a-74d6-a46e-409c7db35002',
          at: '2026-10-06T08:00:00.000Z',
          text: 'Tuesday latte art',
        }),
        // Already gone out earlier today: not "up next".
        entry({
          targetId: '01a0d816-827a-74d6-a46e-409c7db35003',
          at: '2026-10-05T07:00:00.000Z',
          text: 'Too late',
        }),
      ],
      truncated: false,
    },
  ],
  [`GET ${BASE}/accounts/${FB.id}/queue-slots`]: [
    200,
    queue([
      { at: '2026-10-07T09:00:00.000Z', entries: [entry({})] },
      { at: '2026-10-08T09:00:00.000Z', entries: [] },
    ]),
  ],
  [`GET ${BASE}/tasks`]: page([task]),
  [`GET ${BASE}/audit`]: page([
    audit({}),
    audit({
      id: '01a0d816-827a-74d6-a46e-409c7db3c002',
      action: 'target.published',
      actor: { type: 'system', user: null },
      entity: { type: 'post_target', id: '01a0d816-827a-74d6-a46e-409c7db35009' },
      diff: { postId: '01a0d816-827a-74d6-a46e-409c7db34002', network: 'instagram' },
    }),
    audit({
      id: '01a0d816-827a-74d6-a46e-409c7db3c003',
      action: 'workspace.updated',
      entity: { type: 'workspace', id: WID },
    }),
    audit({
      id: '01a0d816-827a-74d6-a46e-409c7db3c004',
      action: 'post.deleted',
      actor: { type: 'user', user: { id: ME, name: 'Priya Raman', avatarUrl: null } },
      entity: { type: 'post', id: '01a0d816-827a-74d6-a46e-409c7db34003' },
    }),
  ]),
});

const region = (name: string) => screen.findByRole('region', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('home', () => {
  it('opens a workspace, with Home first in the sidebar', async () => {
    mockServer(busy());
    const { history } = renderApp('/w/halden');
    // 10:00 in Halden's timezone.
    expect(
      await screen.findByRole('heading', { name: 'Good morning, Priya', level: 1 }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe('/w/halden/home');
    const [nav] = screen.getAllByRole('navigation', { name: 'Main' });
    if (!nav) throw new Error('no sidebar');
    const home = within(nav).getByRole('link', { name: 'Home' });
    expect(home).toHaveAttribute('aria-current', 'page');
    // Above the Calendar.
    expect(
      home.compareDocumentPosition(within(nav).getByRole('link', { name: 'Calendar' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('lists what needs me, each with the button that deals with it', async () => {
    mockServer(busy());
    renderApp('/w/halden/home');
    const attention = await region('Needs attention');
    expect(
      await within(attention).findByRole('link', {
        name: 'Open the post to retry it: Pumpkin spice is back',
      }),
    ).toHaveAttribute('href', '/w/halden/posts/01a0d816-827a-74d6-a46e-409c7db34009');
    expect(within(attention).getByText('A post didn’t go out')).toBeInTheDocument();
    expect(within(attention).getByText('halden.coffee needs signing in again')).toBeInTheDocument();
    expect(
      within(attention).getByRole('link', { name: 'Reconnect halden.coffee' }),
    ).toHaveAttribute('href', '/w/halden/accounts');
    // Waiting for my approval: Marco's, not the one I sent myself, as one row.
    expect(within(attention).getByText('1 post awaiting review')).toBeInTheDocument();
    expect(within(attention).getByText(/^From Marco Alves · /)).toBeInTheDocument();
    expect(within(attention).getByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/w/halden/approvals?post=01a0d816-827a-74d6-a46e-409c7db34011',
    );
    expect(within(attention).queryByText(/Priya Raman/)).not.toBeInTheDocument();
    // Mentions in this workspace only.
    expect(
      within(attention).getAllByRole('button', { name: 'Reply: Marco Alves mentioned you' }),
    ).toHaveLength(1);
    // Failed, reconnect, review and mention: four rows.
    expect(within(attention).getByText('4')).toBeInTheDocument();
  });

  it('counts today at a glance, each count opening its page', async () => {
    mockServer(busy());
    renderApp('/w/halden/home');
    const glance = await screen.findByRole('navigation', { name: 'Today at a glance' });
    const going = await within(glance).findByRole('link', { name: /^Going out today 1 Next at/ });
    expect(going).toHaveAttribute('href', '/w/halden/calendar');
    expect(
      await within(glance).findByRole('link', { name: /^Awaiting review 1 Oldest/ }),
    ).toHaveAttribute('href', '/w/halden/approvals');
    expect(within(glance).getByRole('link', { name: 'Needs fixing 2 Instagram' })).toHaveAttribute(
      'href',
      '/w/halden/posts?tab=failed',
    );
    expect(
      await within(glance).findByRole('link', { name: 'Open tasks 1 1 overdue' }),
    ).toHaveAttribute('href', '/w/halden/tasks');
    expect(await screen.findByText('Next post in 6 hours')).toBeInTheDocument();
  });

  it('shows what goes out today and tomorrow, and a free posting time to fill', async () => {
    mockServer(busy());
    renderApp('/w/halden/home');
    const upNext = await region('Up next');
    expect(
      await within(upNext).findByRole('link', {
        name: /^15:30, Halden Coffee: Autumn menu is here$|^3:30 PM, Halden Coffee: Autumn menu is here$/,
      }),
    ).toHaveAttribute('href', '/w/halden/posts/01a0d816-827a-74d6-a46e-409c7db34001');
    expect(within(upNext).getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(within(upNext).getByRole('heading', { name: 'Tomorrow' })).toBeInTheDocument();
    expect(within(upNext).getByText('Tuesday latte art')).toBeInTheDocument();
    expect(within(upNext).queryByText('Too late')).not.toBeInTheDocument();
    // Wednesday's slot is taken; Thursday's is free.
    const write = within(upNext).getByRole('link', {
      name: /^Write a post for Halden Coffee on Thu/,
    });
    const href = new URL(write.getAttribute('href') ?? '', 'http://localhost');
    expect(href.pathname).toBe('/w/halden/compose');
    expect(href.searchParams.get('at')).toContain('2026-10-08T09:00:00.000Z');
    expect(href.searchParams.get('account')).toContain(FB.id);
  });

  it('lists my tasks, overdue ones marked, and the workspace’s recent activity', async () => {
    const calls = mockServer(busy());
    renderApp('/w/halden/home');
    const tasks = await region('My tasks');
    expect(await within(tasks).findByRole('link', { name: /Write the caption/ })).toHaveAttribute(
      'href',
      `/w/halden/tasks?task=${task.id}`,
    );
    expect(within(tasks).getByText(/^Overdue · /)).toBeInTheDocument();
    expect(within(tasks).getByRole('link', { name: 'Add a task' })).toHaveAttribute(
      'href',
      '/w/halden/tasks?new=true',
    );
    expect(calls.find((c) => c.key === `GET ${BASE}/tasks`)?.search).toContain('assignee=me');

    const activity = await region('Recent activity');
    expect(
      await within(activity).findByRole('link', { name: /Marco Alves approved a post/ }),
    ).toHaveAttribute('href', '/w/halden/posts/01a0d816-827a-74d6-a46e-409c7db34001');
    // A delivery opens its post.
    expect(
      within(activity).getByRole('link', { name: /A post went out on Instagram/ }),
    ).toHaveAttribute('href', '/w/halden/posts/01a0d816-827a-74d6-a46e-409c7db34002');
    expect(within(activity).getByText('Marco Alves made a change')).toBeInTheDocument();
    // The reader is "You".
    expect(within(activity).getByText('You deleted a post')).toBeInTheDocument();
    const asked = new URLSearchParams(calls.find((c) => c.key === `GET ${BASE}/audit`)?.search);
    expect(asked.getAll('action')).toEqual(['post', 'target', 'account', 'member']);

    const actions = await region('Quick actions');
    // New post is in the sidebar already.
    expect(within(actions).queryByRole('link', { name: 'New post' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('link', { name: 'Upload media' })).toHaveAttribute(
      'href',
      '/w/halden/media',
    );
    expect(within(actions).getByRole('link', { name: 'Add to queue' })).toHaveAttribute(
      'href',
      '/w/halden/queue',
    );
    expect(within(actions).getByRole('link', { name: 'Connect account' })).toHaveAttribute(
      'href',
      '/w/halden/accounts',
    );
  });

  it('shows the latest five activity entries, and five more as the list scrolls', async () => {
    const entries = (from: number) =>
      Array.from({ length: 5 }, (_, i) =>
        audit({
          id: `01a0d816-827a-74d6-a46e-409c7db3c1${String(from + i).padStart(2, '0')}`,
          // Alternating, so none fold together.
          action: (from + i) % 2 ? 'post.scheduled' : 'post.created',
          actor: { type: 'user', user: { id: ME, name: 'Priya Raman', avatarUrl: null } },
        }),
      );
    // The list's end, as the browser would report it scrolling into view.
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
    const calls = mockServer({
      ...busy(),
      [`GET ${BASE}/audit`]: ({ url }) =>
        url.searchParams.get('cursor') === 'next'
          ? [200, { items: entries(5), nextCursor: null }]
          : [200, { items: entries(0), nextCursor: 'next' }],
    });
    renderApp('/w/halden/home');
    const activity = await region('Recent activity');
    await within(activity).findAllByText('You started a post');
    expect(within(activity).getAllByRole('listitem')).toHaveLength(5);
    // The reader's own avatar shows their initials, not "Y" for "You".
    expect(within(activity).getAllByText('PR')).toHaveLength(5);
    // Scrolled to the end: the next five load on their own.
    observed.at(-1)?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await waitFor(() => {
      expect(within(activity).getAllByRole('listitem')).toHaveLength(10);
    });
    // The last page: nothing more to load.
    expect(
      within(activity).queryByRole('button', { name: 'Load more activity' }),
    ).not.toBeInTheDocument();
    const asked = calls.filter((c) => c.key === `GET ${BASE}/audit`).map((c) => c.search);
    expect(asked.every((q) => new URLSearchParams(q).get('limit') === '5')).toBe(true);
    expect(asked.some((q) => new URLSearchParams(q).get('cursor') === 'next')).toBe(true);
  });

  it('ticks a task done from Home', async () => {
    const calls = mockServer({
      ...busy(),
      [`PATCH ${BASE}/tasks/${task.id}`]: [200, { ...task, status: 'done' }],
    });
    renderApp('/w/halden/home');
    const tasks = await region('My tasks');
    await userEvent.click(
      await within(tasks).findByRole('checkbox', { name: 'Mark “Write the caption” done' }),
    );
    expect(await screen.findByText('“Write the caption” is done')).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain(`PATCH ${BASE}/tasks/${task.id}`);
  });

  it('says calmly when nothing needs me or is planned, and hides activity when empty', async () => {
    mockServer({
      ...busy(),
      [`GET ${BASE}/accounts`]: [200, { items: [{ ...FB, status: 'active' }] }],
      [`GET ${BASE}/posts`]: page([]),
      [`GET ${BASE}/reviews`]: page([]),
      'GET /api/v1/notifications': [200, { items: [], nextCursor: null, unreadCount: 0 }],
      [`GET ${BASE}/calendar`]: [200, { items: [], truncated: false }],
      [`GET ${BASE}/accounts/${FB.id}/queue-slots`]: [200, queue([])],
      [`GET ${BASE}/tasks`]: page([]),
      [`GET ${BASE}/audit`]: page([]),
    });
    renderApp('/w/halden/home');
    const attention = await region('Needs attention');
    expect(await within(attention).findByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(within(attention).getByText('You’re all caught up')).toBeInTheDocument();
    // Up next stays, saying there's nothing yet and offering to plan something.
    const upNext = await region('Up next');
    expect(
      await within(upNext).findByText('Nothing scheduled for today or tomorrow'),
    ).toBeInTheDocument();
    expect(within(upNext).getByRole('link', { name: 'Schedule a post' })).toHaveAttribute(
      'href',
      '/w/halden/compose',
    );
    // An owner can still add a task.
    const tasks = await region('My tasks');
    expect(await within(tasks).findByText('Nothing assigned to you')).toBeInTheDocument();
    expect(within(tasks).getByRole('link', { name: 'Add a task' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Recent activity' })).not.toBeInTheDocument();
  });

  it('shows a viewer only what they can act on or read', async () => {
    const calls = mockServer(busy('viewer'));
    renderApp('/w/halden/home');
    expect(await region('Up next')).toBeInTheDocument();
    const attention = await region('Needs attention');
    expect(await within(attention).findAllByRole('button', { name: /mentioned you/ })).toHaveLength(
      1,
    );
    expect(screen.queryByRole('region', { name: 'Quick actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Recent activity' })).not.toBeInTheDocument();
    expect(within(attention).queryByText('A post didn’t go out')).not.toBeInTheDocument();
    // Counts only for what they can see: no reviews or fixes.
    const glance = screen.getByRole('navigation', { name: 'Today at a glance' });
    expect(
      within(glance)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href')),
    ).toEqual(['/w/halden/calendar', '/w/halden/tasks']);
    // The viewer's own task, without Add a task.
    expect(within(await region('My tasks')).queryByRole('link', { name: 'Add a task' })).toBeNull();
    expect(within(attention).queryByText(/needs signing in again/)).not.toBeInTheDocument();
    expect(within(await region('Up next')).queryByRole('link', { name: /^Write/ })).toBeNull();
    const asked = calls.map((c) => c.key);
    expect(asked).not.toContain(`GET ${BASE}/audit`);
    expect(asked).not.toContain(`GET ${BASE}/reviews`);
  });
});
