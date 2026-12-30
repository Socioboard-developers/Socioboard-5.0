import { apiRoutes } from '@socioboard/contracts';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { api } from '../../lib/api';
import { isLive } from '../../lib/realtime';
import { ACTIVITY_ACTIONS } from './model';

/** Entries read for Recent activity at a time: the first five, then five more on each scroll. */
export const ACTIVITY_PAGE = 5;

export const homeKeys = {
  /** The workspace's activity log: live post and account changes refresh it. */
  audit: (workspaceId: string) => ['workspaces', workspaceId, 'audit'] as const,
  recent: (workspaceId: string) => ['workspaces', workspaceId, 'audit', 'recent'] as const,
};

/** The latest of what went out, was reviewed or changed (owners and admins), newest first. */
export const recentActivityQuery = (workspaceId: string) =>
  infiniteQueryOptions({
    queryKey: homeKeys.recent(workspaceId),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      api(apiRoutes.audit.listAudit, {
        params: { workspaceId },
        query: {
          limit: ACTIVITY_PAGE,
          action: [...ACTIVITY_ACTIONS],
          ...(pageParam ? { cursor: pageParam } : {}),
        },
        signal,
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Live, post and account changes say when to look again; without it, every minute.
    refetchInterval: () => (isLive() ? false : 60_000),
  });
