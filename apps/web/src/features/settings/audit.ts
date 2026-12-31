import {
  addDays,
  parseLocalDate,
  toLocalDate,
  wallClock,
  zonedTime,
  type AuditEntry,
} from '@socioboard/contracts';

// The workspace's activity log in settings (P5-F3, docs/frontend/areas/workspace-settings.md):
// what the filters ask the log for, and how entries are grouped by the workspace's day.

/** Entries read at a time; more load as the list scrolls. */
export const AUDIT_PAGE = 25;

/** The kinds of activity to filter by, each the log's entities it covers (`post` = `post.*`). */
export const AUDIT_KINDS = {
  posts: ['post', 'target'],
  accounts: ['account', 'connection', 'account_group', 'queue_slots', 'shortener'],
  team: ['member', 'invitation'],
  tasks: ['task'],
  content: ['label', 'media'],
  workspace: ['workspace'],
  support: ['admin'],
} as const;
export type AuditKind = keyof typeof AUDIT_KINDS;

export const isAuditKind = (value: unknown): value is AuditKind =>
  typeof value === 'string' && Object.hasOwn(AUDIT_KINDS, value);

/** The page's filters, kept in its URL so a filtered log can be shared. */
export interface AuditSearch {
  /** A member's user id: what they did. */
  who?: string | undefined;
  kind?: AuditKind | undefined;
  /** First day shown (`YYYY-MM-DD`, the workspace's calendar), included. */
  from?: string | undefined;
  /** Last day shown, included. */
  to?: string | undefined;
}

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const localDateParam = (value: unknown): string | undefined =>
  typeof value === 'string' && LOCAL_DATE.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;

const midnight = { hour: 0, minute: 0 };

/**
 * The log's query for the filters: days are the workspace's, so "from the 3rd" starts at its
 * midnight there and "to the 5th" runs to the end of the 5th.
 */
export function auditQuery(search: AuditSearch, timeZone: string) {
  return {
    ...(search.who ? { actorId: search.who } : {}),
    ...(search.kind ? { action: [...AUDIT_KINDS[search.kind]] } : {}),
    ...(search.from
      ? { from: zonedTime(parseLocalDate(search.from), midnight, timeZone).toISOString() }
      : {}),
    ...(search.to
      ? {
          to: zonedTime(addDays(parseLocalDate(search.to), 1), midnight, timeZone).toISOString(),
        }
      : {}),
  };
}

export const hasFilters = (search: AuditSearch) =>
  Boolean(search.who ?? search.kind ?? search.from ?? search.to);

/** Entries split by the workspace's calendar day, newest day first (the log is newest first). */
export function auditDays(entries: readonly AuditEntry[], timeZone: string) {
  const days: { day: string; entries: AuditEntry[] }[] = [];
  for (const entry of entries) {
    const day = toLocalDate(wallClock(Date.parse(entry.createdAt), timeZone));
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

/** "today", "yesterday", or null for an older day, on the workspace's clock. */
export function nearDay(day: string, now: number, timeZone: string): 'today' | 'yesterday' | null {
  const today = wallClock(now, timeZone);
  if (day === toLocalDate(today)) return 'today';
  if (day === toLocalDate(addDays(today, -1))) return 'yesterday';
  return null;
}
