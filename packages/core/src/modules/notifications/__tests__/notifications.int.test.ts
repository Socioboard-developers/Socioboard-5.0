// Notifications (P2-B8) against Postgres and Valkey: events become notifications for the right
// people, through the channels each chose; the feed, read state and preferences over HTTP; a
// burst becomes one email; live updates go to the user's room.
import {
  ErrorEnvelope,
  NotificationPage,
  NotificationPreferences,
  UnreadCount,
  type ServerEventName,
} from '@socioboard/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp } from '../../../testing';
import type { MailMessage } from '../../../platform';
import type { PostEvents } from '../../posts';
import type { PublishingEvents } from '../../publishing';
import type { SocialAccountEvents } from '../../social-accounts';
import type { TaskEvents } from '../../tasks';
import { createNotifications, EMAIL_WINDOW_MS, sendNotificationEmail } from '../index';

const t = createTestApp();
const notifications = createNotifications(t.platform);
const emailQueue = t.platform.queues.get(notifications.emailQueue);
type Browser = Awaited<ReturnType<typeof t.signUp>>;
type Events = PublishingEvents & SocialAccountEvents & PostEvents & TaskEvents;
const emit = <E extends keyof Events & string>(name: E, payload: Events[E]) =>
  t.platform.events.emit(name, payload);
const code = (res: { body: unknown }) => ErrorEnvelope.safeParse(res.body).data?.error.code;

let owner: Browser;
let admin: Browser;
let editor: Browser;
let viewer: Browser;
let ws = '';
let slug = '';
let editorMemberId = '';
let accountId = '';
let loginId = '';
const base = () => `/api/v1/workspaces/${ws}`;

/** Live updates sent through the platform's emitter, as [room, event]. */
const live: [string, ServerEventName, unknown][] = [];

const feed = async (who: Browser, query = '') =>
  NotificationPage.parse((await who.get(`/api/v1/notifications${query}`)).body);

beforeAll(async () => {
  owner = await t.signUp('nt-owner');
  admin = await t.signUp('nt-admin');
  editor = await t.signUp('nt-editor');
  viewer = await t.signUp('nt-viewer');
  const created = (
    await owner.post('/api/v1/workspaces', {
      name: t.workspaceName('Notify'),
      timezone: 'UTC',
    })
  ).body as { id: string; slug: string };
  ({ id: ws, slug } = created);
  for (const [who, role, label] of [
    [admin, 'admin', 'nt-admin'],
    [editor, 'editor', 'nt-editor'],
    [viewer, 'viewer', 'nt-viewer'],
  ] as const) {
    const inv = await owner.post(`${base()}/invitations`, { email: t.email(label), role });
    await who.post(`/api/v1/invitations/${(inv.body as { id: string }).id}/accept`);
  }
  editorMemberId = (
    await t.db.client.member.findFirstOrThrow({ where: { workspaceId: ws, userId: editor.userId } })
  ).id;
  const login = await t.db.client.socialConnection.create({
    data: {
      workspaceId: ws,
      provider: 'facebook',
      externalUserId: `fb-nt-${ws}`,
      displayName: 'Priya',
      accessTokenEnc: t.platform.crypto.encrypt('token'),
    },
  });
  loginId = login.id;
  accountId = (
    await t.db.client.socialAccount.create({
      data: {
        workspaceId: ws,
        connectionId: login.id,
        network: 'facebook_page',
        externalId: '501',
        displayName: 'Halden Coffee',
      },
    })
  ).id;
  t.platform.realtime.emit = (room, event, payload) => {
    live.push([room, event, payload]);
  };
});

beforeEach(async () => {
  live.length = 0;
  await t.db.client.notification.deleteMany({ where: { workspaceId: ws } });
  await t.db.client.notificationPreference.deleteMany({
    where: { userId: { in: [owner.userId, admin.userId, editor.userId, viewer.userId] } },
  });
});

afterAll(async () => {
  await t.db.client.socialConnection.deleteMany({ where: { workspaceId: ws } }).catch(() => null);
  await t.cleanup();
});

/** A post written by `who`. */
async function post(who: Browser = editor) {
  const res = await who.post(`${base()}/posts`, {
    text: 'Fresh roast',
    targets: [{ accountId }],
  });
  return res.body as { id: string; targets: { id: string }[] };
}

const failed = (postId: string, message = 'Session expired', targetId = postId) =>
  emit('target.failed', {
    workspaceId: ws,
    postId,
    targetId,
    network: 'facebook_page',
    errorKind: 'auth',
    message,
  });

describe('who hears about what', () => {
  it('a failed delivery: its author and the workspace admins, not other members', async () => {
    const p = await post();
    await failed(p.id);
    for (const who of [editor, owner, admin]) {
      const page = await feed(who);
      expect(page.unreadCount).toBe(1);
      expect(page.items[0]).toMatchObject({
        type: 'publish_failed',
        title: 'A post couldn’t be published to Facebook',
        body: 'Session expired',
        link: `/w/${slug}/posts/${p.id}`,
        params: { postId: p.id, network: 'facebook_page', kind: 'auth' },
        workspace: { id: ws, slug },
        readAt: null,
      });
    }
    expect((await feed(viewer)).items).toHaveLength(0);
  });

  it('a published post: its author only', async () => {
    const p = await post();
    await emit('target.published', {
      workspaceId: ws,
      postId: p.id,
      targetId: p.id,
      network: 'facebook_page',
      externalPostId: 'x',
    });
    expect((await feed(editor)).items.map((n) => n.type)).toEqual(['post_published']);
    expect((await feed(owner)).items).toHaveLength(0);
  });

  it('an account needing reconnecting: the admins, with the reason', async () => {
    await emit('account.reauth_required', {
      workspaceId: ws,
      accountId,
      connectionId: accountId,
      reason: 'Priya no longer has permission to post here',
    });
    for (const who of [owner, admin]) {
      expect((await feed(who)).items[0]).toMatchObject({
        type: 'account_reauth_required',
        title: 'Halden Coffee needs reconnecting',
        body: 'Priya no longer has permission to post here',
        link: `/w/${slug}/accounts?account=${accountId}`,
      });
    }
    expect((await feed(editor)).items).toHaveLength(0);
  });

  it('a sign-in expiring: the admins, a week and then a day before, with a link to reconnect it', async () => {
    const expiresAt = new Date(Date.now() + 6 * 86_400_000).toISOString();
    await emit('connection.expiring', {
      workspaceId: ws,
      connectionId: loginId,
      provider: 'facebook',
      expiresAt,
      stage: 'week',
      accountIds: [accountId],
    });
    for (const who of [owner, admin]) {
      expect((await feed(who)).items[0]).toMatchObject({
        type: 'signin_expiring',
        title: 'Your Facebook sign-in for Priya expires within a week',
        body: 'Reconnect it before then, or its account stops posting.',
        link: `/w/${slug}/accounts?login=${loginId}`,
        params: {
          connectionId: loginId,
          login: 'Priya',
          network: 'facebook_page',
          stage: 'week',
          expiresAt,
          accounts: 1,
        },
      });
    }
    expect((await feed(editor)).items).toHaveLength(0);
    expect((await feed(viewer)).items).toHaveLength(0);

    await emit('connection.expiring', {
      workspaceId: ws,
      connectionId: loginId,
      provider: 'facebook',
      expiresAt,
      stage: 'day',
      accountIds: [accountId],
    });
    expect((await feed(owner)).items[0]?.title).toBe(
      'Your Facebook sign-in for Priya expires within a day',
    );
  });

  it('a sign-in expiring whose accounts are all gone tells nobody', async () => {
    await emit('connection.expiring', {
      workspaceId: ws,
      connectionId: loginId,
      provider: 'facebook',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      stage: 'day',
      accountIds: ['00000000-0000-4000-8000-000000000000'],
    });
    expect((await feed(owner)).items).toHaveLength(0);
  });

  it('a deleted workspace notifies nobody', async () => {
    const p = await post();
    await t.db.client.workspace.update({ where: { id: ws }, data: { deletedAt: new Date() } });
    try {
      await failed(p.id);
      expect(await t.db.client.notification.count({ where: { workspaceId: ws } })).toBe(0);
    } finally {
      await t.db.client.workspace.update({ where: { id: ws }, data: { deletedAt: null } });
    }
  });

  it('each new notification goes live to its user, with the unread count', async () => {
    const p = await post();
    await failed(p.id);
    const rooms = live.filter(([, e]) => e === 'notification.new').map(([room]) => room);
    expect(rooms.sort()).toEqual(
      [`user:${editor.userId}`, `user:${owner.userId}`, `user:${admin.userId}`].sort(),
    );
    expect(live[0]?.[2]).toMatchObject({
      unreadCount: 1,
      notification: { type: 'publish_failed' },
    });
  });
});

describe('the feed', () => {
  it('reads one or all, says so live, and counts what is left', async () => {
    for (const msg of ['one', 'two', 'three']) await failed((await post()).id, msg);
    const page = await feed(editor);
    expect(page.items.map((n) => n.body)).toEqual(['three', 'two', 'one']);
    const [newest] = page.items;
    const one = await editor.post(`/api/v1/notifications/${newest?.id ?? ''}/read`);
    expect(UnreadCount.parse(one.body)).toEqual({ unreadCount: 2 });
    // Again is fine, and says nothing new.
    live.length = 0;
    await editor.post(`/api/v1/notifications/${newest?.id ?? ''}/read`);
    expect(live).toHaveLength(0);

    expect((await feed(editor, '?unread=true')).items.map((n) => n.body)).toEqual(['two', 'one']);
    expect((await feed(editor, '?unread=false')).items.map((n) => n.body)).toEqual(['three']);

    const all = await editor.post('/api/v1/notifications/read-all');
    expect(UnreadCount.parse(all.body)).toEqual({ unreadCount: 0 });
    expect(live).toContainEqual([
      `user:${editor.userId}`,
      'notification.read',
      { ids: null, unreadCount: 0 },
    ]);
    // Reading mine leaves others' unread.
    expect((await feed(owner)).unreadCount).toBe(3);
  });

  it('pages newest first, and filters by type', async () => {
    for (let i = 0; i < 3; i++) await failed((await post()).id, `f${String(i)}`);
    const first = await feed(editor, '?limit=2');
    expect(first.items.map((n) => n.body)).toEqual(['f2', 'f1']);
    const next = await feed(editor, `?limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(next.items.map((n) => n.body)).toEqual(['f0']);
    expect(next.nextCursor).toBeNull();
    expect((await feed(editor, '?type=post_published')).items).toHaveLength(0);
  });

  it('someone else’s notification is not found', async () => {
    await failed((await post()).id);
    const [mine] = (await feed(owner)).items;
    const res = await viewer.post(`/api/v1/notifications/${mine?.id ?? ''}/read`);
    expect([res.status, code(res)]).toEqual([404, 'NOTIFICATION_NOT_FOUND']);
    expect((await feed(owner)).unreadCount).toBe(1);
  });

  it('removed from the workspace: its notifications leave the feed and the count', async () => {
    await failed((await post()).id);
    expect((await feed(editor)).unreadCount).toBe(1);
    await owner.send('DELETE', `${base()}/members/${editorMemberId}`);
    try {
      const page = await feed(editor);
      expect(page.items).toHaveLength(0);
      expect(page.unreadCount).toBe(0);
    } finally {
      const inv = await owner.post(`${base()}/invitations`, {
        email: t.email('nt-editor'),
        role: 'editor',
      });
      await editor.post(`/api/v1/invitations/${(inv.body as { id: string }).id}/accept`);
      editorMemberId = (
        await t.db.client.member.findFirstOrThrow({
          where: { workspaceId: ws, userId: editor.userId },
        })
      ).id;
    }
  });

  it('notifications older than 90 days are purged', async () => {
    await failed((await post()).id);
    await t.db.client.notification.updateMany({
      where: { workspaceId: ws, userId: owner.userId },
      data: { createdAt: new Date(Date.now() - 91 * 86_400_000) },
    });
    expect(await notifications.service.purgeExpired()).toBeGreaterThanOrEqual(1);
    expect((await feed(owner)).items).toHaveLength(0);
    expect((await feed(editor)).items).toHaveLength(1);
  });
});

describe('preferences', () => {
  it('every type with its defaults; changing some keeps the rest', async () => {
    const defaults = NotificationPreferences.parse(
      (await editor.get('/api/v1/me/notification-preferences')).body,
    );
    expect(defaults.items).toEqual([
      { type: 'publish_failed', inApp: true, email: true },
      { type: 'post_published', inApp: true, email: false },
      { type: 'account_reauth_required', inApp: true, email: true },
      { type: 'digest', inApp: null, email: false },
      { type: 'review_requested', inApp: true, email: true },
      { type: 'post_approved', inApp: true, email: true },
      { type: 'changes_requested', inApp: true, email: true },
      { type: 'post_commented', inApp: true, email: false },
      { type: 'mentioned', inApp: true, email: true },
      { type: 'task_assigned', inApp: true, email: true },
      { type: 'task_completed', inApp: true, email: false },
      { type: 'task_due', inApp: true, email: true },
      { type: 'signin_expiring', inApp: true, email: true },
    ]);
    const res = await editor.send('PUT', '/api/v1/me/notification-preferences', {
      items: [
        { type: 'publish_failed', inApp: false },
        { type: 'digest', email: true },
      ],
    });
    expect(NotificationPreferences.parse(res.body).items).toEqual([
      { type: 'publish_failed', inApp: false, email: true },
      { type: 'post_published', inApp: true, email: false },
      { type: 'account_reauth_required', inApp: true, email: true },
      { type: 'digest', inApp: null, email: true },
      { type: 'review_requested', inApp: true, email: true },
      { type: 'post_approved', inApp: true, email: true },
      { type: 'changes_requested', inApp: true, email: true },
      { type: 'post_commented', inApp: true, email: false },
      { type: 'mentioned', inApp: true, email: true },
      { type: 'task_assigned', inApp: true, email: true },
      { type: 'task_completed', inApp: true, email: false },
      { type: 'task_due', inApp: true, email: true },
      { type: 'signin_expiring', inApp: true, email: true },
    ]);
  });

  it('a channel a type doesn’t offer can’t be turned on', async () => {
    const res = await editor.send('PUT', '/api/v1/me/notification-preferences', {
      items: [{ type: 'digest', inApp: true }],
    });
    expect([res.status, code(res)]).toEqual([422, 'NOTIFICATION_CHANNEL_NOT_OFFERED']);
  });

  it('in-app off: no notification in the feed, the email still goes', async () => {
    await editor.send('PUT', '/api/v1/me/notification-preferences', {
      items: [{ type: 'publish_failed', inApp: false }],
    });
    const p = await post();
    await failed(p.id);
    expect((await feed(editor)).items).toHaveLength(0);
    expect(await emailItems(editor.userId, `post:${p.id}`)).toHaveLength(1);
  });
});

/** The items waiting in this user's email for this group, in the current window. */
async function emailItems(userId: string, group: string) {
  const window = Math.floor(Date.now() / EMAIL_WINDOW_MS);
  return t.platform.kv.listRange(`notify-email:${userId}:${group}:${String(window)}`);
}

describe('emails', () => {
  const sent: MailMessage[] = [];
  const deps = {
    db: t.db,
    kv: t.platform.kv,
    logger: t.platform.logger,
    notifications: notifications.service,
    appUrl: 'https://app.example.test',
    mailer: {
      send: (m: MailMessage) => {
        sent.push(m);
        return Promise.resolve();
      },
      verify: () => Promise.resolve(true),
      close: () => undefined,
    },
  };
  beforeEach(() => {
    sent.length = 0;
  });

  it('several failures of one post become one email, sent once its window closes', async () => {
    const p = await post();
    const targetId = p.targets[0]?.id;
    await failed(p.id, 'Facebook said no', targetId);
    await failed(p.id, 'Instagram said no', targetId);
    const window = Math.floor(Date.now() / EMAIL_WINDOW_MS);
    const jobId = `email-${editor.userId}-post-${p.id}-${String(window)}`;
    const job = await emailQueue.getJob(jobId);
    expect(job?.data).toEqual({
      userId: editor.userId,
      key: `notify-email:${editor.userId}:post:${p.id}:${String(window)}`,
    });
    expect(await job?.getState()).toBe('delayed');
    // Delayed until the window closes, plus a few seconds.
    expect(job?.opts.delay).toBeLessThanOrEqual(EMAIL_WINDOW_MS + 5_000);

    if (!job) throw new Error('no email job');
    await sendNotificationEmail(deps, job.data);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: t.email('nt-editor'),
      subject: "A post couldn't be published to 2 accounts",
    });
    // Its own design: each delivery's account, network and reason.
    expect(sent[0]?.text).toContain('Halden Coffee on Facebook');
    expect(sent[0]?.text).toContain('Facebook said no');
    expect(sent[0]?.text).toContain('Instagram said no');
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/posts/${p.id}`);
    // Sent once: the items are gone.
    await sendNotificationEmail(deps, job.data);
    expect(sent).toHaveLength(1);
  });

  it('a login’s accounts needing reconnecting: one email naming each, for the admins', async () => {
    // Earlier tests in this window queued some too.
    const key = `notify-email:${owner.userId}:accounts:${ws}:${String(Math.floor(Date.now() / EMAIL_WINDOW_MS))}`;
    await t.platform.kv.delete(key);
    for (const reason of ['Priya lost access', 'Token revoked']) {
      await emit('account.reauth_required', {
        workspaceId: ws,
        accountId,
        connectionId: accountId,
        reason,
      });
    }
    await sendNotificationEmail(deps, { userId: owner.userId, key });
    expect(sent[0]?.subject).toMatch(/^2 accounts need reconnecting in /);
    expect(sent[0]?.text).toContain('Halden Coffee on Facebook');
    expect(sent[0]?.text).toContain('Token revoked');
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/accounts?account=`);
  });

  it('a sign-in expiring: its own email, with when it expires and a link to reconnect it', async () => {
    const key = `notify-email:${admin.userId}:expiring:${ws}:${String(Math.floor(Date.now() / EMAIL_WINDOW_MS))}`;
    await t.platform.kv.delete(key);
    await emit('connection.expiring', {
      workspaceId: ws,
      connectionId: loginId,
      provider: 'facebook',
      expiresAt: '2027-01-04T10:00:00.000Z',
      stage: 'day',
      accountIds: [accountId],
    });
    await sendNotificationEmail(deps, { userId: admin.userId, key });
    expect(sent[0]).toMatchObject({
      to: t.email('nt-admin'),
      subject: 'Your Facebook sign-in for Priya expires soon',
    });
    expect(sent[0]?.text).toContain('Priya on Facebook');
    expect(sent[0]?.text).toContain('Expires 4 Jan 2027, 10:00 UTC');
    expect(sent[0]?.text).toContain('1 account stops posting');
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/accounts?login=${loginId}`);
  });

  /** This window's email key for a user and group, emptied (earlier tests may share the window). */
  async function freshKey(userId: string, group: string) {
    const key = `notify-email:${userId}:${group}:${String(Math.floor(Date.now() / EMAIL_WINDOW_MS))}`;
    await t.platform.kv.delete(key);
    return key;
  }
  const nameOf = async (who: Browser) =>
    (await t.db.client.user.findUniqueOrThrow({ where: { id: who.userId } })).name;

  it('posts sent for review: one email for the approvers, each sender, a link to the queue', async () => {
    const key = await freshKey(owner.userId, `review:${ws}`);
    const [first, second] = [await post(), await post()];
    for (const [p, afterEdit] of [
      [first, false],
      [second, true],
    ] as const) {
      await emit('post.submitted', {
        workspaceId: ws,
        postId: p.id,
        userId: editor.userId,
        authorId: editor.userId,
        note: 'Please check the hashtags',
        afterEdit,
      });
    }
    await sendNotificationEmail(deps, { userId: owner.userId, key });
    expect(sent).toHaveLength(1);
    const editorName = await nameOf(editor);
    expect(sent[0]?.subject).toMatch(/^2 posts are waiting for your review in /);
    expect(sent[0]?.text).toContain(`From ${editorName}`);
    expect(sent[0]?.text).toContain('Approved before, then edited');
    // The queue, not one post; and never the note.
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/approvals`);
    expect(sent[0]?.text).not.toContain(`approvals?post=`);
    expect(sent[0]?.text).not.toContain('hashtags');
  });

  it('one post sent for review (even twice in the window): who sent it, linking to it', async () => {
    const key = await freshKey(owner.userId, `review:${ws}`);
    const p = await post();
    // Sent, taken back and sent again within the window: still one post.
    for (let i = 0; i < 2; i++) {
      await emit('post.submitted', {
        workspaceId: ws,
        postId: p.id,
        userId: editor.userId,
        authorId: editor.userId,
        note: null,
        afterEdit: false,
      });
    }
    await sendNotificationEmail(deps, { userId: owner.userId, key });
    const workspace = await t.db.client.workspace.findUniqueOrThrow({ where: { id: ws } });
    expect(sent[0]?.subject).toBe(
      `${await nameOf(editor)} sent a post for review in ${workspace.name}`,
    );
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/approvals?post=${p.id}`);
  });

  it('approved and changes requested: the author hears who decided, never the note', async () => {
    const ownerName = await nameOf(owner);
    const approved = await post();
    let key = await freshKey(editor.userId, `post:${approved.id}`);
    await emit('post.approved', {
      workspaceId: ws,
      postId: approved.id,
      userId: owner.userId,
      authorId: editor.userId,
      note: 'Lovely photo',
    });
    await sendNotificationEmail(deps, { userId: editor.userId, key });
    expect(sent[0]?.subject).toMatch(new RegExp(`^${ownerName} approved your post in `));
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/posts/${approved.id}`);
    expect(sent[0]?.text).not.toContain('Lovely photo');

    const changes = await post();
    key = await freshKey(editor.userId, `post:${changes.id}`);
    await emit('post.changes_requested', {
      workspaceId: ws,
      postId: changes.id,
      userId: owner.userId,
      authorId: editor.userId,
      note: 'Wrong price in the caption',
    });
    await sendNotificationEmail(deps, { userId: editor.userId, key });
    expect(sent[1]?.subject).toMatch(
      new RegExp(`^${ownerName} asked for changes to your post in `),
    );
    expect(sent[1]?.text).toContain(`https://app.example.test/w/${slug}/compose/${changes.id}`);
    expect(sent[1]?.text).not.toContain('Wrong price');
  });

  it('a task given to someone: who gave it and whether it’s due, never its title', async () => {
    const task = await t.db.client.task.create({
      data: {
        workspaceId: ws,
        title: 'Secret launch plan',
        assigneeId: editor.userId,
        createdById: owner.userId,
        dueAt: new Date(Date.now() + 3 * 24 * 3600_000),
      },
    });
    const key = await freshKey(editor.userId, `task:${task.id}`);
    await emit('task.assigned', {
      workspaceId: ws,
      taskId: task.id,
      userId: owner.userId,
      assigneeId: editor.userId,
    });
    await sendNotificationEmail(deps, { userId: editor.userId, key });
    expect(sent[0]?.subject).toMatch(new RegExp(`^${await nameOf(owner)} gave you a task in `));
    expect(sent[0]?.text).toContain('It has a due date.');
    expect(sent[0]?.text).toContain(`https://app.example.test/w/${slug}/tasks?task=${task.id}`);
    expect(sent[0]?.text).not.toContain('Secret launch plan');
    await t.db.client.task.delete({ where: { id: task.id } });
  });

  it('only types with email on: a published post isn’t emailed by default', async () => {
    const p = await post();
    await emit('target.published', {
      workspaceId: ws,
      postId: p.id,
      targetId: p.id,
      network: 'facebook_page',
      externalPostId: 'x',
    });
    expect(await emailItems(editor.userId, `post:${p.id}`)).toHaveLength(0);
  });

  it('email turned off before the window closes: left out', async () => {
    const p = await post();
    await failed(p.id);
    await editor.send('PUT', '/api/v1/me/notification-preferences', {
      items: [{ type: 'publish_failed', email: false }],
    });
    const window = Math.floor(Date.now() / EMAIL_WINDOW_MS);
    await sendNotificationEmail(deps, {
      userId: editor.userId,
      key: `notify-email:${editor.userId}:post:${p.id}:${String(window)}`,
    });
    expect(sent).toHaveLength(0);
  });

  it('a failed send keeps the items for the retry', async () => {
    const p = await post();
    await failed(p.id);
    const window = Math.floor(Date.now() / EMAIL_WINDOW_MS);
    const data = {
      userId: editor.userId,
      key: `notify-email:${editor.userId}:post:${p.id}:${String(window)}`,
    };
    const down = { ...deps.mailer, send: () => Promise.reject(new Error('SMTP down')) };
    await expect(sendNotificationEmail({ ...deps, mailer: down }, data)).rejects.toThrow();
    await sendNotificationEmail(deps, data);
    expect(sent).toHaveLength(1);
  });
});
