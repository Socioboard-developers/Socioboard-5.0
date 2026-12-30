// The workspace's activity log (GET /workspaces/:wid/audit, P4-F8) against Postgres: who may read
// it, newest first with pages, the filters, who is named, what is never returned, and deliveries
// from the worker joining it.
import { ErrorEnvelope, type AuditEntry } from '@socioboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp } from '../../../testing';

const t = createTestApp();
type Browser = Awaited<ReturnType<typeof t.signUp>>;
interface Page {
  items: AuditEntry[];
  nextCursor: string | null;
}

let owner: Browser;
let admin: Browser;
let editor: Browser;
let viewer: Browser;
let ws = '';
let other = '';
const base = () => `/api/v1/workspaces/${ws}`;
const code = (res: { body: unknown }) => ErrorEnvelope.safeParse(res.body).data?.error.code;

async function read(who: Browser, query = '') {
  const res = await who.get(`${base()}/audit${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Page;
}

async function join(who: Browser, name: string, role: 'admin' | 'editor' | 'viewer') {
  const inv = await owner.post(`${base()}/invitations`, { email: t.email(name), role });
  await who.post(`/api/v1/invitations/${(inv.body as { id: string }).id}/accept`);
}

/** An entry written straight to the log, `minutesAgo` back, for the order and date checks. */
async function entry(over: {
  action: string;
  minutesAgo: number;
  actorType?: 'user' | 'admin' | 'system';
  actorUserId?: string | null;
  workspaceId?: string;
}) {
  return t.db.client.auditLog.create({
    data: {
      workspaceId: over.workspaceId ?? ws,
      actorUserId: over.actorUserId ?? null,
      actorType: over.actorType ?? 'system',
      action: over.action,
      entityType: over.action.split('.')[0] ?? 'x',
      entityId: null,
      ip: '203.0.113.9',
      userAgent: 'Secret Browser/1.0',
      createdAt: new Date(Date.now() - over.minutesAgo * 60_000),
    },
  });
}

beforeAll(async () => {
  owner = await t.signUp('au-owner');
  admin = await t.signUp('au-admin');
  editor = await t.signUp('au-editor');
  viewer = await t.signUp('au-viewer');
  const create = async (name: string) =>
    (
      (await owner.post('/api/v1/workspaces', { name: t.workspaceName(name), timezone: 'UTC' }))
        .body as { id: string }
    ).id;
  ws = await create('AU');
  other = await create('AU other');
  await join(admin, 'au-admin', 'admin');
  await join(editor, 'au-editor', 'editor');
  await join(viewer, 'au-viewer', 'viewer');
});

afterAll(() => t.cleanup());

describe('the workspace activity log', () => {
  it('is for owners and admins; editors and viewers are refused', async () => {
    expect((await read(owner)).items.length).toBeGreaterThan(0);
    expect((await read(admin)).items.length).toBeGreaterThan(0);
    for (const who of [editor, viewer]) {
      const res = await who.get(`${base()}/audit`);
      expect([res.status, code(res)]).toEqual([403, 'FORBIDDEN']);
    }
  });

  it('lists what happened here, newest first, naming who did it, never the IP or browser', async () => {
    const { items } = await read(owner);
    for (const i of items) {
      expect(Object.keys(i).sort()).toEqual([
        'action',
        'actor',
        'createdAt',
        'diff',
        'entity',
        'id',
      ]);
    }
    const actions = items.map((i) => i.action);
    // Joining came after inviting; the workspace was created first of all.
    expect(actions.at(-1)).toBe('workspace.created');
    expect(actions.indexOf('member.joined')).toBeLessThan(actions.indexOf('member.invited'));
    const created = items.at(-1);
    expect(created?.actor).toEqual({
      type: 'user',
      user: { id: owner.userId, name: 'au-owner', avatarUrl: null },
    });
    expect(created?.entity).toEqual({ type: 'workspace', id: ws });
    const invited = items.find((i) => i.action === 'member.invited');
    expect(invited?.diff).toMatchObject({ role: expect.any(String) as string });
    // Nothing from the owner's other workspace; the stored IP and browser never come back.
    const here = await entry({ action: 'post_label.created', minutesAgo: 0 });
    const elsewhere = await entry({ action: 'post.created', minutesAgo: 0, workspaceId: other });
    const after = await read(owner);
    expect(after.items[0]?.id).toBe(here.id);
    expect(after.items.map((i) => i.id)).not.toContain(elsewhere.id);
    const text = JSON.stringify(after);
    expect(text).not.toContain('203.0.113.9');
    expect(text).not.toContain('Secret Browser');
  });

  it('pages through the log without repeating or skipping an entry', async () => {
    const all = (await read(owner, '?limit=100')).items.map((i) => i.id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Page = await read(owner, `?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all);
    const bad = await owner.get(`${base()}/audit?cursor=nonsense`);
    expect(code(bad)).toBe('INVALID_CURSOR');
  });

  it('filters by action (exact, or a whole entity), by who and by date', async () => {
    const old = await entry({
      action: 'post.approved',
      minutesAgo: 600,
      actorUserId: admin.userId,
      actorType: 'user',
    });
    const recent = await entry({ action: 'post.deleted', minutesAgo: 5 });

    const exact = await read(owner, '?action=post.approved');
    expect(exact.items.map((i) => i.id)).toEqual([old.id]);
    const posts = await read(owner, '?action=post');
    expect(posts.items.map((i) => i.id)).toEqual([recent.id, old.id]);
    const either = await read(owner, '?action=post.deleted&action=workspace');
    expect(either.items.map((i) => i.action).sort()).toEqual(['post.deleted', 'workspace.created']);
    // `post` is an entity, not a prefix of any word: `posting.x` would not match.
    const bad = await owner.get(`${base()}/audit?action=Post.Approved`);
    expect(code(bad)).toBe('VALIDATION_FAILED');

    const byAdmin = await read(owner, `?actorId=${admin.userId}`);
    expect(byAdmin.items.map((i) => i.action)).toEqual(
      expect.arrayContaining(['post.approved', 'member.joined']),
    );
    expect(byAdmin.items.every((i) => i.actor.user?.id === admin.userId)).toBe(true);

    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const lastHour = await read(owner, `?action=post&from=${hourAgo}`);
    expect(lastHour.items.map((i) => i.id)).toEqual([recent.id]);
    const before = await read(owner, `?action=post&to=${hourAgo}`);
    expect(before.items.map((i) => i.id)).toEqual([old.id]);
  });

  it('names people only when they acted as themselves: support and the system stay unnamed', async () => {
    const support = await entry({
      action: 'admin.target_retried',
      minutesAgo: 1,
      actorType: 'admin',
      actorUserId: owner.userId,
    });
    const system = await entry({ action: 'account.reauth_required', minutesAgo: 1 });
    const { items } = await read(owner, '?action=admin&action=account');
    expect(items.find((i) => i.id === support.id)?.actor).toEqual({ type: 'admin', user: null });
    expect(items.find((i) => i.id === system.id)?.actor).toEqual({ type: 'system', user: null });
  });

  it('records what the worker delivered or gave up on', async () => {
    const targetId = '01a0d816-827a-74d6-a46e-409c7db3b001';
    const postId = '01a0d816-827a-74d6-a46e-409c7db3b002';
    await t.platform.events.emit('target.published', {
      workspaceId: ws,
      postId,
      targetId,
      network: 'facebook_page',
      externalPostId: 'fb-1',
    });
    await t.platform.events.emit('target.failed', {
      workspaceId: ws,
      postId,
      targetId,
      network: 'facebook_page',
      errorKind: 'auth',
      message: 'token expired',
    });
    const { items } = await read(owner, '?action=target');
    expect(items.map((i) => [i.action, i.actor.type, i.entity, i.diff])).toEqual([
      [
        'target.failed',
        'system',
        { type: 'post_target', id: targetId },
        { postId, network: 'facebook_page', errorKind: 'auth' },
      ],
      [
        'target.published',
        'system',
        { type: 'post_target', id: targetId },
        { postId, network: 'facebook_page' },
      ],
    ]);
  });
});
