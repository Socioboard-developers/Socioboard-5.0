import {
  addDays,
  toLocalDate,
  wallClock,
  zonedTime,
  type AuditEntry,
  type CalendarEntry,
  type QueueSlots,
} from '@socioboard/contracts';

/** Up to this many rows in a list on Home; the page it comes from has the rest. */
export const HOME_LIST_MAX = 5;
/** Free queue slots are looked for over the coming week. */
export const OPEN_SLOT_DAYS = 7;
/** Queues read for free slots: each is a request, so only the first accounts. */
export const OPEN_SLOT_ACCOUNTS = 5;

/**
 * Today and tomorrow on the workspace's clock: where each starts, and where tomorrow ends (the end
 * of the range Up next asks for).
 */
export function upNextRange(now: number, timeZone: string) {
  const today = wallClock(now, timeZone);
  const midnight = { hour: 0, minute: 0 };
  const tomorrow = addDays(today, 1);
  return {
    today: toLocalDate(today),
    tomorrow: toLocalDate(tomorrow),
    from: zonedTime(today, midnight, timeZone).toISOString(),
    to: zonedTime(addDays(today, 2), midnight, timeZone).toISOString(),
  };
}

/** Scheduled entries still to go, soonest first, split by the workspace's day. */
export function upNextDays(
  entries: readonly CalendarEntry[],
  now: number,
  timeZone: string,
): { day: 'today' | 'tomorrow'; entries: CalendarEntry[] }[] {
  const { today, tomorrow } = upNextRange(now, timeZone);
  const coming = entries
    .filter((e) => e.status === 'scheduled' && Date.parse(e.at) >= now)
    .sort((a, b) => a.at.localeCompare(b.at));
  const dayOf = (e: CalendarEntry) => toLocalDate(wallClock(Date.parse(e.at), timeZone));
  const days: { day: 'today' | 'tomorrow'; entries: CalendarEntry[] }[] = [
    { day: 'today', entries: coming.filter((e) => dayOf(e) === today) },
    { day: 'tomorrow', entries: coming.filter((e) => dayOf(e) === tomorrow) },
  ];
  return days.filter((d) => d.entries.length > 0);
}

export interface OpenSlot {
  account: { id: string; name: string };
  at: string;
}

/**
 * Each account's next posting time with nothing in it over the coming week ("Instagram has
 * nothing on Thursday"), soonest first. Slots too soon to schedule into are skipped.
 */
export function nextOpenSlots(
  queues: readonly { account: { id: string; name: string }; slots: QueueSlots }[],
  now: number,
  minLeadMs: number,
): OpenSlot[] {
  const until = now + OPEN_SLOT_DAYS * 86_400_000;
  return queues
    .flatMap(({ account, slots }) => {
      const free = slots.upcoming.find((s) => {
        const at = Date.parse(s.at);
        return s.entries.length === 0 && at >= now + minLeadMs && at < until;
      });
      return free ? [{ account, at: free.at }] : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

/** What Home's recent activity asks the log for: posts going out, reviews and account changes. */
export const ACTIVITY_ACTIONS = ['post', 'target', 'account', 'member'] as const;

/** The post an entry is about, when there is one: a post, or one of its deliveries. */
export function activityPostId(entry: AuditEntry): string | null {
  if (entry.entity.type === 'post') return entry.entity.id;
  const postId = entry.diff?.postId;
  return entry.entity.type === 'post_target' && typeof postId === 'string' ? postId : null;
}

/**
 * The same person doing the same thing several times in a row (deleting four posts) reads as one
 * line with a count; the first entry of a run is the latest.
 */
export function groupActivity(entries: readonly AuditEntry[]) {
  const groups: { entry: AuditEntry; count: number }[] = [];
  const who = (e: AuditEntry) => `${e.actor.type}:${e.actor.user?.id ?? ''}`;
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.entry.action === entry.action && who(last.entry) === who(entry)) {
      last.count += 1;
    } else {
      groups.push({ entry, count: 1 });
    }
  }
  return groups;
}

/** "Good morning" until noon, "afternoon" until six, then "evening", on the workspace's clock. */
export function partOfDay(now: number, timeZone: string): 'morning' | 'afternoon' | 'evening' {
  const { hour } = wallClock(now, timeZone);
  return hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
}
