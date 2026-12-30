import { NetworkId, type AuditEntry } from '@socioboard/contracts';
import { Avatar, Button, cn, networkName, Spinner } from '@socioboard/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { relativeTime } from '../../../lib/format';
import { useNow } from '../../../lib/use-now';
import { useWorkspace } from '../../../lib/workspace';
import { recentActivityQuery } from '../api';
import { activityPostId, groupActivity } from '../model';
import { HomeSection, SectionError, SectionSkeleton } from './section';

const WORDED = {
  post: [
    'created',
    'updated',
    'publish_requested',
    'submitted',
    'approved',
    'changes_requested',
    'withdrawn',
    'scheduled',
    'rescheduled',
    'recurrence_set',
    'recurrence_stopped',
    'unscheduled',
    'deleted',
  ],
  target: ['published', 'failed'],
  account: ['connected', 'disconnected', 'reauth_required'],
  member: ['invited', 'joined', 'role_changed', 'account_access_changed', 'removed'],
} as const;
type Worded = {
  [E in keyof typeof WORDED]: `${E}.${(typeof WORDED)[E][number]}`;
}[keyof typeof WORDED];

function isWorded(action: string): action is Worded {
  const [entity, verb] = action.split('.');
  const verbs = WORDED[entity as keyof typeof WORDED] as readonly string[] | undefined;
  return verbs?.includes(verb ?? '') ?? false;
}

/** Entries whose words name the network. */
const NAMES_NETWORK = new Set<string>([
  'target.published',
  'target.failed',
  'account.connected',
  'account.disconnected',
]);

/** Who did it, as the activity names them: "You" for the reader. */
function useActorName() {
  const { t } = useTranslation('home');
  const { me } = useWorkspace();
  return (entry: AuditEntry) =>
    (entry.actor.user?.id === me.user.id ? t('activity.you') : entry.actor.user?.name) ??
    (entry.actor.type === 'system'
      ? t('activity.system')
      : entry.actor.type === 'admin'
        ? t('activity.support')
        : t('activity.someone'));
}

/** One entry in words: "Priya approved a post", "A post went out on Instagram". */
function useActivityWording() {
  const { t } = useTranslation('home');
  const actorName = useActorName();
  return (entry: AuditEntry) => {
    const actor = actorName(entry);
    const network = NetworkId.safeParse(entry.diff?.network);
    // A network this version doesn't know (or none recorded) reads generically.
    if (!isWorded(entry.action) || (NAMES_NETWORK.has(entry.action) && !network.success)) {
      return t('activity.fallback', { actor });
    }
    return t(`activity.${entry.action}`, {
      actor,
      network: network.success ? networkName(network.data) : '',
    });
  };
}

/**
 * At the end of the list: loads the next five on its own when it scrolls into view inside the
 * list's box, with a spinner meanwhile. No button shows; one appears only for someone who Tabs to
 * it (keyboards, and browsers without IntersectionObserver).
 */
function LoadMore({
  root,
  loading,
  onLoad,
}: {
  root: RefObject<HTMLDivElement | null>;
  loading: boolean;
  onLoad: () => void;
}) {
  const { t } = useTranslation('home');
  const sentinel = useRef<HTMLDivElement>(null);
  const latest = useRef(onLoad);
  useEffect(() => {
    latest.current = onLoad;
  });
  useEffect(() => {
    const node = sentinel.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) latest.current();
      },
      { root: root.current, rootMargin: '80px' },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [root]);
  return (
    <div ref={sentinel} className="flex min-h-8 items-center justify-center py-1">
      {loading ? (
        <Spinner label={t('activity.loading')} />
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={onLoad}
          className="sr-only focus-visible:not-sr-only"
        >
          {t('activity.more')}
        </Button>
      )}
    </div>
  );
}

/**
 * The workspace's latest activity from its log, for owners and admins: what went out, reviews,
 * scheduling and account and member changes, five at a time (more as the list scrolls). An entry
 * about a post opens it.
 */
export function RecentActivity() {
  const { t, i18n } = useTranslation('home');
  const { workspace } = useWorkspace();
  const now = useNow();
  const word = useActivityWording();
  const actorName = useActorName();
  const activity = useInfiniteQuery(recentActivityQuery(workspace.id));
  const box = useRef<HTMLDivElement>(null);

  if (activity.isPending) {
    return (
      <HomeSection title={t('activity.title')}>
        <SectionSkeleton rows={3} />
      </HomeSection>
    );
  }
  // Folded across everything loaded so far, so a run split by a page still reads as one line.
  const groups = groupActivity(activity.data?.pages.flatMap((p) => p.items) ?? []);
  if (groups.length === 0 && !activity.isError) return null;

  return (
    <HomeSection title={t('activity.title')}>
      {activity.isError ? (
        <SectionError onRetry={() => void activity.refetch()} />
      ) : (
        <div ref={box} className="-mx-2 max-h-[21rem] overflow-y-auto overscroll-contain">
          <ol className="flex flex-col">
            {groups.map(({ entry, count }) => {
              const postId = count === 1 ? activityPostId(entry) : null;
              const body = (
                <>
                  <Avatar
                    name={entry.actor.user?.name ?? actorName(entry)}
                    src={entry.actor.user?.avatarUrl ?? null}
                    size="lg"
                    decorative
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-ink text-[15px] leading-snug font-medium">
                      {word(entry)}
                      {count > 1 && (
                        <span className="text-ink-3"> · {t('activity.times', { count })}</span>
                      )}
                    </span>
                    <time dateTime={entry.createdAt} className="text-ink-3 text-[13px]">
                      {relativeTime(entry.createdAt, now, i18n.language)}
                    </time>
                  </span>
                </>
              );
              const line = 'flex items-center gap-3.5 rounded-xl px-2 py-2.5';
              return (
                <li key={entry.id} className="border-hair border-b last:border-b-0">
                  {postId && entry.action !== 'post.deleted' ? (
                    <Link
                      to="/w/$slug/posts/$postId"
                      params={{ slug: workspace.slug, postId }}
                      className={cn(
                        line,
                        'hover:bg-chip cursor-pointer transition-colors duration-150',
                        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-[-2px]',
                      )}
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className={line}>{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
          {activity.hasNextPage && (
            <LoadMore
              root={box}
              loading={activity.isFetchingNextPage}
              onLoad={() => {
                if (!activity.isFetchingNextPage) void activity.fetchNextPage();
              }}
            />
          )}
        </div>
      )}
    </HomeSection>
  );
}
