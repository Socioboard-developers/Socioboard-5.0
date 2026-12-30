import { cn, networkName, Skeleton } from '@socioboard/ui';
import { Link, type LinkProps } from '@tanstack/react-router';
import {
  AtSign,
  Clock,
  Image,
  Layers,
  Send,
  SquareCheck,
  Sun,
  Sunrise,
  Sunset,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { relativeTime } from '../../../lib/format';
import { useCan } from '../../../lib/permissions';
import { useNow } from '../../../lib/use-now';
import { useWorkspaceTime } from '../../../lib/use-workspace-time';
import { useWorkspace } from '../../../lib/workspace';
import { GettingStarted } from '../../onboarding';
import { countOf, useAttention, useMyTasks, useUpNext } from '../data';
import { partOfDay } from '../model';
import { MyTasks } from './my-tasks';
import { NeedsAttention } from './needs-attention';
import { RecentActivity } from './recent-activity';
import { HomeSection, IconBadge, type Tone } from './section';
import { UpNext } from './up-next';

const DAY_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset } as const;

/** "in 45 minutes", "in 2 hours": how long until a time still to come. */
function untilWords(at: string, now: number, locale: string) {
  const minutes = Math.max(1, Math.round((Date.parse(at) - now) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return minutes < 60
    ? rtf.format(minutes, 'minute')
    : rtf.format(Math.round(minutes / 60), 'hour');
}

/** "Good evening, Priya", today's date on the workspace's clock, and when the next post goes. */
function Greeting() {
  const { t, i18n } = useTranslation('home');
  const { me } = useWorkspace();
  const time = useWorkspaceTime();
  const can = useCan();
  const now = useNow();
  const { next } = useUpNext();
  const first = me.user.name.trim().split(/\s+/)[0] ?? '';
  const part = partOfDay(now, time.timeZone);
  const Icon = DAY_ICON[part];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <Icon className="text-accent size-10 shrink-0 stroke-[1.5]" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h1 className="text-ink text-3xl font-bold tracking-tight">
          {t(`greeting.${part}`, { name: first })}
        </h1>
        <p className="text-ink-2 text-sm">
          {t('greeting.today', { date: time.format(new Date(now), 'day'), zone: time.zone })}
        </p>
      </div>
      {can('calendar:read') && next && (
        <span className="glass-chip text-ink inline-flex h-9 items-center gap-2.5 rounded-full px-4 text-sm font-medium">
          <span className="bg-success size-2.5 rounded-full" aria-hidden="true" />
          {t('greeting.nextPost', { when: untilWords(next.at, now, i18n.language) })}
        </span>
      )}
    </div>
  );
}

/** One count at the top: an icon, what's counted, the number and a line about it. */
function StatCard({
  icon,
  tone,
  label,
  value,
  hint,
  ...link
}: LinkProps & {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  value: string | null;
  hint: string;
}) {
  return (
    <Link
      {...link}
      className={cn(
        'glass-chip flex cursor-pointer items-start gap-4 rounded-2xl px-4 py-4',
        'hover:bg-glass-solid transition-colors duration-150',
        'focus-visible:outline-ring focus-visible:outline-2',
      )}
    >
      <IconBadge icon={icon} tone={tone} square />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-ink text-[15px] font-medium">{label}</span>
        {value === null ? (
          <Skeleton className="my-1 h-8 w-10 rounded-md" />
        ) : (
          <span className="text-ink text-3xl leading-tight font-bold tabular-nums">{value}</span>
        )}
        <span className="text-ink-2 truncate text-sm">{hint}</span>
      </span>
    </Link>
  );
}

/** Today at a glance: what goes out, what waits for review, what to fix and the reader's tasks. */
function TodayStats() {
  const { t, i18n } = useTranslation('home');
  const { workspace } = useWorkspace();
  const time = useWorkspaceTime();
  const can = useCan();
  const now = useNow();
  const slug = workspace.slug;
  const { calendar, today } = useUpNext();
  const a = useAttention();
  const { tasks, items, more } = useMyTasks();

  const cards = [];
  if (can('calendar:read')) {
    const [first] = today;
    cards.push(
      <StatCard
        key="going"
        to="/w/$slug/calendar"
        params={{ slug }}
        search={{}}
        icon={Send}
        tone="success"
        label={t('stats.going')}
        value={calendar.isPending ? null : String(today.length)}
        hint={
          first ? t('stats.nextAt', { time: time.format(first.at, 'time') }) : t('stats.noneToday')
        }
      />,
    );
  }
  if (a.approves) {
    const [oldest] = a.waiting;
    cards.push(
      <StatCard
        key="review"
        to="/w/$slug/approvals"
        params={{ slug }}
        icon={Clock}
        tone="warning"
        label={t('stats.review')}
        value={a.loading ? null : countOf(a.waiting.length, a.moreWaiting)}
        hint={
          oldest
            ? t('stats.oldest', { when: relativeTime(oldest.submittedAt, now, i18n.language) })
            : t('stats.allReviewed')
        }
      />,
    );
  }
  if (a.fixes || a.reconnects) {
    const networks = [
      ...new Set([
        ...a.posts.flatMap((p) =>
          p.targets.filter((x) => x.status === 'failed').map((x) => x.account.network),
        ),
        ...a.reconnect.map((acc) => acc.network),
      ]),
    ];
    cards.push(
      <StatCard
        key="fixing"
        {...(a.fixes
          ? { to: '/w/$slug/posts', params: { slug }, search: { tab: 'failed' } }
          : { to: '/w/$slug/accounts', params: { slug } })}
        icon={TriangleAlert}
        tone="danger"
        label={t('stats.fixing')}
        value={a.loading ? null : countOf(a.posts.length + a.reconnect.length, a.morePosts)}
        hint={networks.length > 0 ? networks.map(networkName).join(', ') : t('stats.allGood')}
      />,
    );
  }
  const overdue = items.filter((x) => x.dueAt !== null && Date.parse(x.dueAt) < now).length;
  cards.push(
    <StatCard
      key="tasks"
      to="/w/$slug/tasks"
      params={{ slug }}
      icon={SquareCheck}
      tone="violet"
      label={t('stats.tasks')}
      value={tasks.isPending ? null : countOf(items.length, more)}
      hint={
        overdue > 0
          ? t('stats.overdue', { count: overdue })
          : items.length > 0
            ? t('stats.onTrack')
            : t('stats.noTasks')
      }
    />,
  );

  return (
    <nav
      aria-label={t('stats.title')}
      className="grid grid-cols-1 gap-3 @lg:grid-cols-2 @5xl:grid-cols-4"
    >
      {cards}
    </nav>
  );
}

/** One quick action: an icon over what it does, opening its page. */
function ActionTile({
  icon: Icon,
  title,
  ...link
}: LinkProps & { icon: LucideIcon; title: string }) {
  return (
    <Link
      {...link}
      className={cn(
        'border-hair-strong flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border px-2 py-4 text-center',
        'text-ink hover:bg-chip transition-colors duration-150',
        'focus-visible:outline-ring focus-visible:outline-2',
      )}
    >
      <Icon className="size-7 stroke-[1.5]" aria-hidden="true" />
      <span className="text-[13px] font-medium">{title}</span>
    </Link>
  );
}

/** Upload media, Add to queue and Connect account, for whoever may do each. */
function QuickActions() {
  const { t } = useTranslation('home');
  const { workspace } = useWorkspace();
  const can = useCan();
  const slug = workspace.slug;
  const upload = can('media:upload');
  const queue = can('posts:create') && can('calendar:read');
  const connect = can('accounts:connect');
  if (!upload && !queue && !connect) return null;
  return (
    <HomeSection title={t('actions.title')}>
      <div className="grid grid-cols-3 gap-3">
        {upload && (
          <ActionTile
            to="/w/$slug/media"
            params={{ slug }}
            icon={Image}
            title={t('actions.upload')}
          />
        )}
        {queue && (
          <ActionTile
            to="/w/$slug/queue"
            params={{ slug }}
            icon={Layers}
            title={t('actions.addToQueue')}
          />
        )}
        {connect && (
          <ActionTile
            to="/w/$slug/accounts"
            params={{ slug }}
            icon={AtSign}
            title={t('actions.connect')}
          />
        )}
      </div>
    </HomeSection>
  );
}

/**
 * `/w/:slug/home` (P4-F8, docs/frontend/areas/home.md): what needs the reader today. A greeting
 * and today's counts, then what to do on the left and ways in and what happened on the right (one
 * column when the page is narrow). Each section loads on its own; what shows follows the role.
 */
export function HomePage() {
  const can = useCan();
  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6">
        <Greeting />
        <TodayStats />
        <div className="grid grid-cols-1 items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="flex min-w-0 flex-col gap-5">
            <NeedsAttention />
            {can('calendar:read') && <UpNext />}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <GettingStarted />
            <QuickActions />
            <MyTasks />
            {can('workspace:update') && <RecentActivity />}
          </div>
        </div>
      </div>
    </div>
  );
}
