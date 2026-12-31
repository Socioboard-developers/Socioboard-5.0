import { apiRoutes } from '@socioboard/contracts';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import { api } from '../../lib/api';
import { membersKey, membersQuery } from '../../lib/members';
import { isLive } from '../../lib/realtime';
import { AUDIT_PAGE, auditQuery, type AuditSearch } from './audit';

export { membersQuery };

export const workspaceKeys = {
  detail: (workspaceId: string) => ['workspaces', workspaceId] as const,
  members: membersKey,
  invitations: (workspaceId: string) => ['workspaces', workspaceId, 'invitations'] as const,
  /** Under the workspace's `audit` key, so live post and account changes refresh it too. */
  auditLog: (workspaceId: string, search: AuditSearch) =>
    ['workspaces', workspaceId, 'audit', 'log', search] as const,
};

export const workspaceQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: workspaceKeys.detail(workspaceId),
    queryFn: ({ signal }) =>
      api(apiRoutes.workspaces.getWorkspace, { params: { workspaceId }, signal }),
  });

export const invitationsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: workspaceKeys.invitations(workspaceId),
    queryFn: async ({ signal }) =>
      (await api(apiRoutes.workspaces.listInvitations, { params: { workspaceId }, signal })).items,
  });

/** The activity log for the filters, newest first, a page at a time. */
export const auditLogQuery = (workspaceId: string, search: AuditSearch, timeZone: string) =>
  infiniteQueryOptions({
    queryKey: workspaceKeys.auditLog(workspaceId, search),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api(apiRoutes.audit.listAudit, {
        params: { workspaceId },
        query: {
          limit: AUDIT_PAGE,
          ...auditQuery(search, timeZone),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        signal,
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Live, post and account changes say when to look again; without it, every minute.
    refetchInterval: () => (isLive() ? false : 60_000),
  });
