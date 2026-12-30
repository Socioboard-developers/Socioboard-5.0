// Public surface of the audit module (docs/backend/modules/audit.md). Phase 0: the write path;
// phase 4: the workspace's activity log.
export { auditPurgeQueue } from './jobs';
export { AUDITED, registerAuditListeners } from './listeners';
export { registerAuditRoutes } from './routes';
export { createAuditLog, type AuditEntry, type AuditLog } from './service';
export { createAuditViewService, type AuditViewService } from './view';
