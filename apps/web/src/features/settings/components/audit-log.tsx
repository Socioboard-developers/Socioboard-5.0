import { NetworkId, ROLES, type AuditEntry, type Role } from '@socioboard/contracts';
import {
  Avatar,
  Button,
  cn,
  EmptyState,
  FormField,
  Input,
  networkName,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Spinner,
} from '@socioboard/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { formatLocalDate } from '../../../lib/time';
import { useNow } from '../../../lib/use-now';
import { useWorkspaceTime } from '../../../lib/use-workspace-time';
import { useWorkspace } from '../../../lib/workspace';
import { auditLogQuery, membersQuery } from '../api';
import {
  AUDIT_KINDS,
  auditDays,
  hasFilters,
  isAuditKind,
  nearDay,
  type AuditSearch,
} from '../audit';

const ALL = 'all';

/** Actions with their own words; anything else (a newer action) reads "… made a change". */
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
  connection: ['added', 'removed'],
  account_group: ['created', 'updated', 'deleted'],
  queue_slots: ['updated'],
  shortener: ['connected', 'updated', 'disconnected'],
  member: ['invited', 'joined', 'role_changed', 'account_access_changed', 'removed'],
  invitation: ['revoked', 'declined'],
  task: ['created', 'updated', 'deleted'],
  label: ['created', 'updated', 'deleted'],
  media: ['deleted'],
  workspace: ['created', 'updated', 'ownership_transferred'],
  admin: ['target_cancelled', 'target_retried'],
} as const;
type Worded = {
  [E in keyof typeof WORDED]: `${E}.${(typeof WORDED)[E][number]}`;
}[keyof typeof WORDED];

function isWorded(action: string): action is Worded {
  const [entity, verb] = action.split('.');
  const verbs = WORDED[entity as keyof typeof WORDED] as readonly string[] | undefined;
  return verbs?.includes(verb ?? '') ?? false;
}

/** Entries whose words name the network; without a known one they read generically. */
const NAMES_NETWORK = new Set<string>([
  'target.published',
  'target.failed',
  'account.connected',
  'account.disconnected',
]);

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** Who did it: "You" for the reader, else their name, Socioboard or Socioboard support. */
function useActorName() {
  const { t } = useTranslation('settings');
  const { me } = useWorkspace();
  return (entry: AuditEntry) =>
    (entry.actor.user?.id === me.user.id ? t('audit.you') : entry.actor.user?.name) ??
    (entry.actor.type === 'system'
      ? t('audit.system')
      : entry.actor.type === 'admin'
        ? t('audit.support')
        : t('audit.someone'));
}

/** An entry in words, and a second line with what the log kept about it (never ids). */
function useAuditWording() {
  const { t } = useTranslation('settings');
  const actorName = useActorName();
  const role = (value: unknown) =>
    ROLES.includes(value as Role) ? t(`roles.${value as Role}`) : null;
  return (entry: AuditEntry): { line: string; detail: string | null } => {
    const actor = actorName(entry);
    const network = NetworkId.safeParse(entry.diff?.network);
    if (!isWorded(entry.action) || (NAMES_NETWORK.has(entry.action) && !network.success)) {
      return { line: t('audit.fallback', { actor }), detail: null };
    }
    const line = t(`audit.actions.${entry.action}`, {
      actor,
      network: network.success ? networkName(network.data) : '',
    });
    const diff = entry.diff ?? {};
    let detail: string | null = null;
    switch (entry.action) {
      case 'member.invited': {
        const email = text(diff.email);
        const as = role(diff.role);
        detail = email && as ? t('audit.detail.invited', { email, role: as }) : email;
        break;
      }
      case 'member.joined': {
        const as = role(diff.role);
        detail = as && t('audit.detail.as', { role: as });
        break;
      }
      case 'member.role_changed': {
        const from = role(diff.from);
        const to = role(diff.to);
        detail = from && to ? t('audit.detail.roleChange', { from, to }) : null;
        break;
      }
      case 'task.created':
      case 'task.deleted':
      case 'label.created':
      case 'label.deleted':
      case 'account_group.created':
      case 'account_group.updated':
      case 'account_group.deleted': {
        const name = text(diff.title) ?? text(diff.name);
        detail = name && t('audit.detail.quoted', { name });
        break;
      }
      case 'target.failed':
        detail = t('audit.detail.failed');
        break;
    }
    return { line, detail };
  };
}

/** Where an entry leads: its post (or the post of a delivery), or the task. */
function entryLink(entry: AuditEntry, slug: string) {
  const postId =
    entry.entity.type === 'post'
      ? entry.entity.id
      : entry.entity.type === 'post_target'
        ? text(entry.diff?.postId)
        : null;
  if (postId && entry.action !== 'post.deleted') {
    return { to: '/w/$slug/posts/$postId', params: { slug, postId } } as const;
  }
  if (entry.entity.type === 'task' && entry.entity.id && entry.action !== 'task.deleted') {
    return {
      to: '/w/$slug/tasks',
      params: { slug },
      search: { view: 'all', task: entry.entity.id },
    } as const;
  }
  return null;
}

/**
 * At the end of the list: loads the next page on its own when it scrolls into view, with a
 * spinner meanwhile. The button shows only for someone who Tabs to it (keyboards, and browsers
 * without IntersectionObserver).
 */
function LoadMore({ loading, onLoad }: { loading: boolean; onLoad: () => void }) {
  const { t } = useTranslation('settings');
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
      { rootMargin: '200px' },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);
  return (
    <div ref={sentinel} className="flex min-h-10 items-center justify-center py-2">
      {loading ? (
        <Spinner label={t('audit.loading')} />
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={onLoad}
          className="sr-only focus-visible:not-sr-only"
        >
          {t('audit.more')}
        </Button>
      )}
    </div>
  );
}

function Filters({
  search,
  onSearchChange,
}: {
  search: AuditSearch;
  onSearchChange: (patch: Partial<AuditSearch>) => void;
}) {
  const { t } = useTranslation('settings');
  const { workspace } = useWorkspace();
  const members = useQuery(membersQuery(workspace.id));
  const people = [...(members.data ?? [])].sort((a, b) => a.user.name.localeCompare(b.user.name));
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_9.5rem_9.5rem_auto] lg:items-end">
      <FormField label={t('audit.filters.who')}>
        {(p) => (
          <Select
            value={search.who ?? ALL}
            onValueChange={(v) => {
              onSearchChange({ who: v === ALL ? undefined : v });
            }}
          >
            <SelectTrigger {...p}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('audit.filters.everyone')}</SelectItem>
              {people.map((m) => (
                <SelectItem key={m.user.id} value={m.user.id}>
                  {m.user.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label={t('audit.filters.kind')}>
        {(p) => (
          <Select
            value={search.kind ?? ALL}
            onValueChange={(v) => {
              onSearchChange({ kind: isAuditKind(v) ? v : undefined });
            }}
          >
            <SelectTrigger {...p}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t('audit.filters.anything')}</SelectItem>
              {Object.keys(AUDIT_KINDS)
                .filter(isAuditKind)
                .map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {t(`audit.kinds.${kind}`)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
      </FormField>
      <FormField label={t('audit.filters.from')}>
        {(p) => (
          <Input
            {...p}
            type="date"
            value={search.from ?? ''}
            max={search.to}
            onChange={(e) => {
              onSearchChange({ from: e.target.value || undefined });
            }}
          />
        )}
      </FormField>
      <FormField label={t('audit.filters.to')}>
        {(p) => (
          <Input
            {...p}
            type="date"
            value={search.to ?? ''}
            min={search.from}
            onChange={(e) => {
              onSearchChange({ to: e.target.value || undefined });
            }}
          />
        )}
      </FormField>
      {hasFilters(search) && (
        <Button
          variant="ghost"
          onClick={() => {
            onSearchChange({ who: undefined, kind: undefined, from: undefined, to: undefined });
          }}
        >
          {t('audit.filters.clear')}
        </Button>
      )}
    </div>
  );
}

/**
 * `/w/:slug/settings/audit`: who did what in the workspace, newest first, by the workspace's day;
 * filtered by person, kind of activity and dates (kept in the URL). An entry about a post or a
 * task opens it.
 */
export function AuditLog({
  search,
  onSearchChange,
}: {
  search: AuditSearch;
  onSearchChange: (patch: Partial<AuditSearch>) => void;
}) {
  const { t, i18n } = useTranslation('settings');
  const { workspace } = useWorkspace();
  const time = useWorkspaceTime();
  const now = useNow();
  const word = useAuditWording();
  const actorName = useActorName();
  const log = useInfiniteQuery(auditLogQuery(workspace.id, search, time.timeZone));
  const entries = log.data?.pages.flatMap((p) => p.items) ?? [];

  const dayName = (day: string) => {
    const near = nearDay(day, now, time.timeZone);
    return near ? t(`audit.${near}`) : formatLocalDate(day, i18n.language);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-ink text-sm font-semibold">{t('audit.title')}</h2>
        <p className="text-ink-3 text-[13px] leading-relaxed">
          {t('audit.description', { zone: time.zone })}
        </p>
      </div>
      <Filters search={search} onSearchChange={onSearchChange} />

      {log.isPending ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : log.isError ? (
        <EmptyState
          title={t('audit.loadError')}
          action={
            <Button variant="secondary" onClick={() => void log.refetch()}>
              {t('audit.retry')}
            </Button>
          }
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<History />}
          title={hasFilters(search) ? t('audit.noMatch') : t('audit.empty')}
          description={hasFilters(search) ? t('audit.noMatchHint') : t('audit.emptyHint')}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {auditDays(entries, time.timeZone).map(({ day, entries: dayEntries }) => (
            <section key={day} aria-label={dayName(day)} className="flex flex-col gap-1">
              <h3 className="text-ink-3 px-2 text-xs font-semibold tracking-wide uppercase">
                {dayName(day)}
              </h3>
              <ol className="flex flex-col">
                {dayEntries.map((entry) => {
                  const { line, detail } = word(entry);
                  const link = entryLink(entry, workspace.slug);
                  const body = (
                    <>
                      <Avatar
                        name={entry.actor.user?.name ?? actorName(entry)}
                        src={entry.actor.user?.avatarUrl ?? null}
                        decorative
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-ink text-sm leading-snug font-medium">{line}</span>
                        {detail && (
                          <span className="text-ink-3 truncate text-[13px]">{detail}</span>
                        )}
                      </span>
                      <time
                        dateTime={entry.createdAt}
                        title={time.format(entry.createdAt, 'long')}
                        className="text-ink-3 shrink-0 text-[13px] tabular-nums"
                      >
                        {time.format(entry.createdAt, 'time')}
                      </time>
                    </>
                  );
                  const row = 'flex items-center gap-3 rounded-xl px-2 py-2.5';
                  return (
                    <li key={entry.id} className="border-hair border-b last:border-b-0">
                      {link ? (
                        <Link
                          {...link}
                          className={cn(
                            row,
                            'hover:bg-chip cursor-pointer transition-colors duration-150',
                            'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-[-2px]',
                          )}
                        >
                          {body}
                        </Link>
                      ) : (
                        <div className={row}>{body}</div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {log.hasNextPage && (
            <LoadMore
              loading={log.isFetchingNextPage}
              onLoad={() => {
                if (!log.isFetchingNextPage) void log.fetchNextPage();
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}
