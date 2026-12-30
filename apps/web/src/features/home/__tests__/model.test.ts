// Home's model: today and tomorrow on the workspace's clock, and each account's next free
// posting time.
import type { AuditEntry, CalendarEntry } from '@socioboard/contracts';
import { describe, expect, it } from 'vitest';

import {
  activityPostId,
  groupActivity,
  nextOpenSlots,
  partOfDay,
  upNextDays,
  upNextRange,
} from '../model';

const at = (iso: string) => Date.parse(iso);
const entry = (iso: string, status: CalendarEntry['status'] = 'scheduled') =>
  ({ at: iso, status, targetId: iso }) as CalendarEntry;

describe('up next', () => {
  it('is today and tomorrow where the workspace is, not where the reader is', () => {
    // 20:00 UTC on Monday is already 01:30 on Tuesday in Kolkata.
    const range = upNextRange(at('2026-10-05T20:00:00Z'), 'Asia/Kolkata');
    expect(range).toEqual({
      today: '2026-10-06',
      tomorrow: '2026-10-07',
      from: '2026-10-05T18:30:00.000Z',
      to: '2026-10-07T18:30:00.000Z',
    });
  });

  it('splits what is still to go by day, soonest first, leaving out what already went', () => {
    const now = at('2026-10-05T10:00:00Z');
    const days = upNextDays(
      [
        entry('2026-10-06T08:00:00.000Z'),
        entry('2026-10-05T15:00:00.000Z'),
        entry('2026-10-05T09:00:00.000Z'),
        entry('2026-10-05T12:00:00.000Z'),
        entry('2026-10-05T16:00:00.000Z', 'failed'),
      ],
      now,
      'UTC',
    );
    expect(days.map((d) => [d.day, d.entries.map((e) => e.at)])).toEqual([
      ['today', ['2026-10-05T12:00:00.000Z', '2026-10-05T15:00:00.000Z']],
      ['tomorrow', ['2026-10-06T08:00:00.000Z']],
    ]);
    expect(upNextDays([], now, 'UTC')).toEqual([]);
  });
});

describe('free posting times', () => {
  const slots = (upcoming: { at: string; entries: unknown[] }[]) =>
    ({ timezone: 'UTC', slots: [], upcoming }) as never;
  const now = at('2026-10-05T10:00:00Z');

  it('gives each account its next empty slot this week, soonest first', () => {
    const open = nextOpenSlots(
      [
        {
          account: { id: 'a', name: 'Facebook' },
          slots: slots([
            // Too soon to schedule into, then taken, then free.
            { at: '2026-10-05T10:01:00.000Z', entries: [] },
            { at: '2026-10-06T09:00:00.000Z', entries: [{}] },
            { at: '2026-10-08T09:00:00.000Z', entries: [] },
          ]),
        },
        {
          account: { id: 'b', name: 'Instagram' },
          slots: slots([{ at: '2026-10-07T09:00:00.000Z', entries: [] }]),
        },
        {
          // Free only after the coming week.
          account: { id: 'c', name: 'Threads' },
          slots: slots([{ at: '2026-10-13T09:00:00.000Z', entries: [] }]),
        },
      ],
      now,
      2 * 60_000,
    );
    expect(open).toEqual([
      { account: { id: 'b', name: 'Instagram' }, at: '2026-10-07T09:00:00.000Z' },
      { account: { id: 'a', name: 'Facebook' }, at: '2026-10-08T09:00:00.000Z' },
    ]);
  });
});

describe('activity', () => {
  const base = { id: 'x', action: 'post.approved', actor: { type: 'system', user: null } } as const;

  it('opens the post an entry is about: the post itself, or one of its deliveries', () => {
    expect(
      activityPostId({ ...base, entity: { type: 'post', id: 'p1' }, diff: null, createdAt: '' }),
    ).toBe('p1');
    expect(
      activityPostId({
        ...base,
        entity: { type: 'post_target', id: 't1' },
        diff: { postId: 'p2' },
        createdAt: '',
      }),
    ).toBe('p2');
    expect(
      activityPostId({ ...base, entity: { type: 'member', id: 'm1' }, diff: null, createdAt: '' }),
    ).toBeNull();
  });
});

describe('grouped activity', () => {
  const e = (id: string, action: string, userId: string): AuditEntry => ({
    id,
    action,
    actor: { type: 'user', user: { id: userId, name: userId, avatarUrl: null } },
    entity: { type: 'post', id: null },
    diff: null,
    createdAt: '',
  });

  it('folds the same person doing the same thing in a row into one line with a count', () => {
    const groups = groupActivity([
      e('1', 'post.deleted', 'sam'),
      e('2', 'post.deleted', 'sam'),
      e('3', 'post.deleted', 'sam'),
      e('4', 'post.deleted', 'ana'),
      e('5', 'post.approved', 'ana'),
      e('6', 'post.deleted', 'sam'),
    ]);
    expect(groups.map((g) => [g.entry.id, g.count])).toEqual([
      ['1', 3],
      ['4', 1],
      ['5', 1],
      ['6', 1],
    ]);
  });

  it('keeps every line: the list loads more as it scrolls', () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      e(String(i), i % 2 ? 'post.created' : 'post.updated', 'sam'),
    );
    expect(groupActivity(many)).toHaveLength(20);
  });
});

describe('greeting', () => {
  it('follows the workspace’s clock', () => {
    const at = Date.parse('2026-10-05T07:00:00Z');
    expect(partOfDay(at, 'UTC')).toBe('morning');
    // 12:30 in Kolkata, 20:00 in Los Angeles the evening before.
    expect(partOfDay(at, 'Asia/Kolkata')).toBe('afternoon');
    expect(partOfDay(Date.parse('2026-10-05T03:00:00Z'), 'America/Los_Angeles')).toBe('evening');
  });
});
