import { auditRoutes as r } from '@socioboard/contracts';

import type { ApiRouter } from '../../platform';
import type { AuditViewService } from './view';

/** Mounts the audit routes (contracts: auditRoutes). */
export function registerAuditRoutes(api: ApiRouter, view: AuditViewService) {
  api.route(r.listAudit, ({ member, query }) => view.list(member.workspaceId, query));
}
