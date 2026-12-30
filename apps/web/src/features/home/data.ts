import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { useCan } from '../../lib/permissions';
import { useNow } from '../../lib/use-now';
import { useWorkspaceTime } from '../../lib/use-workspace-time';
import { useWorkspace } from '../../lib/workspace';
import { accountsQuery } from '../accounts';
import { reviewsQuery } from '../approvals';
import { calendarQuery } from '../calendar';
import { notificationListQuery } from '../notifications';
import { postListQuery } from '../posts';
import { tasksQuery, TODO } from '../tasks';
import { upNextDays, upNextRange } from './model';

const MENTIONS = { unread: true, type: 'mentioned' } as const;
const MINE = { assignee: 'me', status: TODO } as const;

/**
 * What Needs attention and the counts above it read: failed posts, accounts to sign in again,
 * posts waiting for the reader's review and unread mentions, each only for who can deal with it.
 * The counts and the section ask for the same lists, so each is one request.
 */
export function useAttention() {
  const { workspace, me } = useWorkspace();
  const can = useCan();
  // Other screens may have the same lists cached, so the rows check the role again rather than
  // trusting a query that was never run here.
  const fixes = can('posts:create');
  const reconnects = can('accounts:connect');
  const approves = can('posts:approve');
  const failed = useInfiniteQuery({ ...postListQuery(workspace.id, 'failed'), enabled: fixes });
  const accounts = useQuery({ ...accountsQuery(workspace.id), enabled: reconnects });
  const reviews = useInfiniteQuery({
    ...reviewsQuery(workspace.id, 'pending'),
    enabled: approves,
  });
  const mentions = useInfiniteQuery(notificationListQuery(MENTIONS));

  const sources = [
    ...(fixes ? [failed] : []),
    ...(reconnects ? [accounts] : []),
    ...(approves ? [reviews] : []),
    mentions,
  ];
  return {
    fixes,
    reconnects,
    approves,
    loading: sources.some((s) => s.isLoading),
    broken: sources.find((s) => s.isError),
    posts: fixes ? (failed.data?.pages[0]?.items ?? []) : [],
    morePosts: fixes && failed.hasNextPage,
    reconnect: reconnects
      ? (accounts.data ?? []).filter((a) => a.status === 'reauth_required')
      : [],
    // Oldest first; the reader's own wait for someone else.
    waiting: (approves ? (reviews.data?.pages[0]?.items ?? []) : []).filter(
      (r) => r.submittedBy?.id !== me.user.id,
    ),
    moreWaiting: approves && reviews.hasNextPage,
    mentioned: (mentions.data?.pages[0]?.items ?? []).filter(
      (n) => n.workspace?.id === workspace.id,
    ),
  };
}

/** Today's and tomorrow's scheduled posts still to go, on the workspace's clock. */
export function useUpNext() {
  const { workspace } = useWorkspace();
  const time = useWorkspaceTime();
  const can = useCan();
  const now = useNow();
  const range = upNextRange(now, time.timeZone);
  const calendar = useQuery({
    ...calendarQuery(workspace.id, { from: range.from, to: range.to, status: ['scheduled'] }),
    enabled: can('calendar:read'),
  });
  const days = upNextDays(calendar.data?.items ?? [], now, time.timeZone);
  return {
    calendar,
    days,
    today: days.find((d) => d.day === 'today')?.entries ?? [],
    next: days[0]?.entries[0],
  };
}

/** The reader's tasks not done yet, the soonest due first. */
export function useMyTasks() {
  const { workspace } = useWorkspace();
  const tasks = useInfiniteQuery(tasksQuery(workspace.id, MINE));
  return {
    tasks,
    items: tasks.data?.pages[0]?.items ?? [],
    more: tasks.hasNextPage,
  };
}

/** A count from a list's first page: "25+" when there are more pages. */
export function countOf(n: number, more: boolean) {
  return more ? `${n}+` : String(n);
}
