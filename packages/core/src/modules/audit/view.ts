import type { AuditEntry, ListAuditQuery } from '@socioboard/contracts';
import type { Prisma } from '@socioboard/db';

import {
  afterCursor,
  createUrlSigner,
  decodeCursor,
  toPage,
  type Db,
  type Storage,
} from '../../platform';

/**
 * The workspace's activity log (`GET /workspaces/:wid/audit`, `workspace:update`): its entries,
 * newest first. The IP and user agent stay in the log for support; platform admins act unnamed.
 */
export function createAuditViewService({ db, storage }: { db: Db; storage: Storage | undefined }) {
  const signUrl = createUrlSigner(storage);

  async function list(workspaceId: string, query: ListAuditQuery) {
    const rows = await db.forWorkspace(workspaceId).auditLog.findMany({
      where: {
        AND: [
          query.actorId ? { actorUserId: query.actorId } : {},
          query.action
            ? {
                OR: query.action.map((a) =>
                  a.includes('.') ? { action: a } : { action: { startsWith: `${a}.` } },
                ),
              }
            : {},
          query.from ? { createdAt: { gte: new Date(query.from) } } : {},
          query.to ? { createdAt: { lt: new Date(query.to) } } : {},
          query.cursor ? afterCursor(decodeCursor(query.cursor)) : {},
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });
    const page = toPage(rows, query.limit);
    // Only people acting as themselves are named.
    const userIds = [
      ...new Set(
        page.items.flatMap((r) => (r.actorType === 'user' && r.actorUserId ? [r.actorUserId] : [])),
      ),
    ];
    const users = new Map(
      (
        await db.client.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, image: true, avatarKey: true },
        })
      ).map((u) => [u.id, u]),
    );
    const items = await Promise.all(
      page.items.map(async (r): Promise<AuditEntry> => {
        const u = r.actorType === 'user' && r.actorUserId ? users.get(r.actorUserId) : undefined;
        return {
          id: r.id,
          action: r.action,
          actor: {
            type: r.actorType,
            user: u
              ? { id: u.id, name: u.name, avatarUrl: await signUrl(u.avatarKey ?? u.image) }
              : null,
          },
          entity: { type: r.entityType, id: r.entityId },
          diff: isRecord(r.diff) ? r.diff : null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    );
    return { items, nextCursor: page.nextCursor };
  }

  return { list };
}

export type AuditViewService = ReturnType<typeof createAuditViewService>;

const isRecord = (v: Prisma.JsonValue | null): v is Record<string, Prisma.JsonValue> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
