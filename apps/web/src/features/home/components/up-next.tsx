import { SCHEDULE_MIN_LEAD_MINUTES, type CalendarEntry } from '@socioboard/contracts';
import { Button, cn, NetworkIcon } from '@socioboard/ui';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarPlus, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useCan } from '../../../lib/permissions';
import { useNow } from '../../../lib/use-now';
import { useWorkspaceTime } from '../../../lib/use-workspace-time';
import { useWorkspace } from '../../../lib/workspace';
import { accountsQuery, queueSlotsQuery } from '../../accounts';
import { useUpNext } from '../data';
import { HOME_LIST_MAX, nextOpenSlots, OPEN_SLOT_ACCOUNTS } from '../model';
import { HomeSection, SectionEmpty, SectionError, SectionSkeleton } from './section';

/** The post's picture with its network's mark on the corner; the mark alone without one. */
function Preview({ entry }: { entry: CalendarEntry }) {
  return (
    <span className="relative size-14 shrink-0 sm:h-14 sm:w-20" aria-hidden="true">
      {entry.thumbnailUrl ? (
        <img
          src={entry.thumbnailUrl}
          alt=""
          loading="lazy"
          className="border-hair size-full rounded-lg border object-cover"
        />
      ) : (
        <span className="bg-chip border-hair flex size-full items-center justify-center rounded-lg border">
          <NetworkIcon network={entry.account.network} size="md" decorative />
        </span>
      )}
      {entry.thumbnailUrl && (
        <NetworkIcon
          network={entry.account.network}
          size="sm"
          variant="tile"
          decorative
          className="ring-canvas absolute -right-1.5 -bottom-1.5 rounded-full ring-2"
        />
      )}
    </span>
  );
}

/**
 * What goes out today and tomorrow on the workspace's clock, as a timeline, and accounts with a
 * free posting time in the coming week, each with a way to fill it.
 */
export function UpNext() {
  const { t } = useTranslation('home');
  const { workspace } = useWorkspace();
  const time = useWorkspaceTime();
  const can = useCan();
  const now = useNow();
  const slug = workspace.slug;
  const { calendar, days } = useUpNext();

  const accounts = useQuery(accountsQuery(workspace.id));
  const queued = (accounts.data ?? [])
    .filter((a) => a.status === 'active')
    .slice(0, OPEN_SLOT_ACCOUNTS);
  const queues = useQueries({
    queries: queued.map((a) => queueSlotsQuery(workspace.id, a.id)),
  });
  const queueKey = queues.map((q) => q.dataUpdatedAt).join(',');
  const queuedIds = queued.map((a) => a.id).join(',');
  const open = useMemo(
    () =>
      nextOpenSlots(
        queued.flatMap((a, i) => {
          const slots = queues[i]?.data;
          return slots ? [{ account: { id: a.id, name: a.displayName }, slots }] : [];
        }),
        now,
        SCHEDULE_MIN_LEAD_MINUTES * 60_000,
      ).slice(0, HOME_LIST_MAX),
    // The queries' data, by when each last changed (the arrays themselves are new each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queuedIds, queueKey, now],
  );

  const more = {
    to: '/w/$slug/calendar',
    params: { slug },
    search: {},
    label: t('upNext.calendar'),
  } as const;
  if (calendar.isPending || accounts.isPending || queues.some((q) => q.isPending)) {
    return (
      <HomeSection title={t('upNext.title')} more={more}>
        <SectionSkeleton rows={3} />
      </HomeSection>
    );
  }
  const empty = days.length === 0 && open.length === 0 && !calendar.isError;

  return (
    <HomeSection title={t('upNext.title')} more={more}>
      {calendar.isError && <SectionError onRetry={() => void calendar.refetch()} />}
      {empty && (
        <SectionEmpty
          icon={CalendarPlus}
          title={t('upNext.empty')}
          hint={t('upNext.emptyHint')}
          action={
            can('posts:create') && (
              <Button asChild size="sm" variant="primary">
                <Link to="/w/$slug/compose/{-$postId}" params={{ slug, postId: undefined }}>
                  <Plus aria-hidden="true" />
                  {t('upNext.schedule')}
                </Link>
              </Button>
            )
          }
        />
      )}
      {days.map((d) => (
        <div key={d.day} className="flex flex-col gap-2">
          <h3 className="text-ink-2 text-xs font-bold tracking-wider uppercase">
            {t(`upNext.${d.day}`)}
          </h3>
          <div className="relative">
            <span
              className="bg-hair-strong absolute top-4 bottom-4 left-[5px] w-0.5"
              aria-hidden="true"
            />
            <ol className="relative flex flex-col gap-2">
              {d.entries.slice(0, HOME_LIST_MAX).map((e) => {
                const when = time.format(e.at, 'time');
                return (
                  <li key={e.targetId} className="relative">
                    <Link
                      to="/w/$slug/posts/$postId"
                      params={{ slug, postId: e.postId }}
                      aria-label={t('upNext.entry', {
                        time: when,
                        account: e.account.displayName,
                        text: e.text,
                      })}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-xl py-1.5 pr-2 sm:gap-4',
                        'hover:bg-chip transition-colors duration-150',
                        'focus-visible:outline-ring focus-visible:outline-2',
                      )}
                    >
                      <span
                        className="bg-accent ring-canvas relative size-3 shrink-0 rounded-full ring-4"
                        aria-hidden="true"
                      />
                      <span className="text-ink w-12 shrink-0 text-base font-semibold tabular-nums">
                        {when}
                      </span>
                      <Preview entry={e} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-ink truncate text-[15px] font-semibold">
                          {e.account.displayName}
                        </span>
                        <span className="text-ink-3 truncate text-[13px]">
                          {e.text.trim() || t('attention.noText')}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ))}
      {open.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-ink-2 text-xs font-bold tracking-wider uppercase">
            {t('upNext.openSlots')}
          </h3>
          <ul className="flex flex-col gap-2">
            {open.map((s) => {
              const when = time.format(s.at, 'long');
              return (
                <li
                  key={s.account.id}
                  className="border-hair-strong flex items-center gap-3 rounded-xl border border-dashed px-3 py-2"
                >
                  <span className="text-ink-2 min-w-0 flex-1 text-[13px]">
                    {t('upNext.openSlot', { account: s.account.name, when })}
                  </span>
                  {can('posts:create') && (
                    <Button asChild size="sm">
                      <Link
                        to="/w/$slug/compose/{-$postId}"
                        params={{ slug, postId: undefined }}
                        search={{ at: s.at, account: s.account.id }}
                        aria-label={t('upNext.writeFor', { account: s.account.name, when })}
                      >
                        <Plus aria-hidden="true" />
                        {t('upNext.write')}
                      </Link>
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </HomeSection>
  );
}
