import { z } from 'zod';

import { Id, IsoDateTime, page, PageQuery } from './common';
import { defineRoute } from './route';

// The workspace's activity log (docs/backend/modules/audit.md): what the audit module recorded,
// for owners and admins. Home's recent activity reads it (P4-F8); the settings view is P5-F3.

const Person = z.object({ id: Id, name: z.string(), avatarUrl: z.url().nullable() });

export const AuditActorType = z.enum(['user', 'admin', 'system']);
export type AuditActorType = z.infer<typeof AuditActorType>;

/** `entity.verb` (`post.approved`), or just the entity (`post`) for all of its actions. */
export const AuditActionFilter = z.string().regex(/^[a-z_]+(\.[a-z_]+)?$/);

export const AuditEntry = z.object({
  id: Id,
  /** `entity.verb`, e.g. `post.approved`, `member.role_changed`, `target.published`. */
  action: z.string(),
  /**
   * Who did it. `user` is null for the system and for platform admins (support acts unnamed), and
   * when the person's account was deleted.
   */
  actor: z.object({ type: AuditActorType, user: Person.nullable() }),
  entity: z.object({ type: z.string(), id: z.string().nullable() }),
  /** What changed or extra facts, secrets already stripped; null when nothing was kept. */
  diff: z.record(z.string(), z.unknown()).nullable(),
  createdAt: IsoDateTime,
});
export type AuditEntry = z.infer<typeof AuditEntry>;

export const ListAuditQuery = PageQuery.extend({
  /** A user id: what they did. */
  actorId: Id.optional(),
  action: z
    .union([AuditActionFilter, z.array(AuditActionFilter)])
    .transform((a) => (Array.isArray(a) ? a : [a]))
    .optional(),
  /** From this instant (included) … */
  from: IsoDateTime.optional(),
  /** … to this one (excluded). */
  to: IsoDateTime.optional(),
});
export type ListAuditQuery = z.infer<typeof ListAuditQuery>;

export const auditRoutes = {
  listAudit: defineRoute({
    method: 'GET',
    path: '/api/v1/workspaces/:workspaceId/audit',
    access: 'workspace:update',
    summary: 'The workspace’s activity log, newest first (filter by actor, action, date)',
    params: z.object({ workspaceId: Id }),
    query: ListAuditQuery,
    responses: { 200: page(AuditEntry) },
  }),
};
