import type { AuditEntry } from '@socioboard/contracts';
import { describe, expect, it } from 'vitest';

import { auditDays, auditQuery, hasFilters, localDateParam, nearDay } from '../audit';

const entry = (id: string, createdAt: string): AuditEntry => ({
  id,
  action: 'post.created',
  actor: { type: 'system', user: null },
  entity: { type: 'post', id: null },
  diff: null,
  createdAt,
});

describe('activity log filters', () => {
  it('asks for nothing extra without filters', () => {
    expect(auditQuery({}, 'UTC')).toEqual({});
    expect(hasFilters({})).toBe(false);
  });

  it('turns a kind into the entities it covers and a person into their id', () => {
    expect(auditQuery({ kind: 'accounts', who: 'u1' }, 'UTC')).toEqual({
      actorId: 'u1',
      action: ['account', 'connection', 'account_group', 'queue_slots', 'shortener'],
    });
    expect(hasFilters({ kind: 'posts' })).toBe(true);
  });

  it('reads days on the workspace’s clock, the last day included', () => {
    // Kolkata is 5:30 ahead of UTC: its 3 Oct starts at 18:30 UTC on the 2nd.
    expect(auditQuery({ from: '2026-10-03', to: '2026-10-05' }, 'Asia/Kolkata')).toEqual({
      from: '2026-10-02T18:30:00.000Z',
      to: '2026-10-05T18:30:00.000Z',
    });
  });

  it('keeps only real dates from the URL', () => {
    expect(localDateParam('2026-10-03')).toBe('2026-10-03');
    expect(localDateParam('2026-13-40')).toBeUndefined();
    expect(localDateParam('yesterday')).toBeUndefined();
    expect(localDateParam(3)).toBeUndefined();
  });
});

describe('activity log days', () => {
  it('splits entries by the workspace’s day, newest first', () => {
    const days = auditDays(
      [
        entry('a', '2026-10-05T20:00:00.000Z'), // 6 Oct, 01:30 in Kolkata
        entry('b', '2026-10-05T10:00:00.000Z'),
        entry('c', '2026-10-04T10:00:00.000Z'),
      ],
      'Asia/Kolkata',
    );
    expect(days.map((d) => [d.day, d.entries.map((e) => e.id)])).toEqual([
      ['2026-10-06', ['a']],
      ['2026-10-05', ['b']],
      ['2026-10-04', ['c']],
    ]);
  });

  it('names today and yesterday', () => {
    const now = Date.parse('2026-10-06T12:00:00.000Z');
    expect(nearDay('2026-10-06', now, 'UTC')).toBe('today');
    expect(nearDay('2026-10-05', now, 'UTC')).toBe('yesterday');
    expect(nearDay('2026-10-04', now, 'UTC')).toBeNull();
  });
});
