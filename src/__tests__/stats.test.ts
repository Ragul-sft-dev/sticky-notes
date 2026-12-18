import { describe, expect, it } from 'vitest';
import { calculateCheckinStats } from '../lib/stats';
import type { CheckinItem } from '../types/database';

function makeCheckin(
  overrides: Partial<CheckinItem> & Pick<CheckinItem, 'id' | 'status' | 'scheduled_for'>,
): CheckinItem {
  return {
    user_id: 'u1',
    note_id: 'n1',
    task_title: 'Task',
    note_color: 'butter',
    reminder_sent_at: overrides.scheduled_for,
    next_checkin_at: null,
    checkin_sent_at: overrides.scheduled_for,
    nudge_count: 0,
    skip_reason: null,
    snooze_until: null,
    action_token: 'tok',
    resolved_at: overrides.scheduled_for,
    created_at: overrides.scheduled_for,
    updated_at: overrides.scheduled_for,
    ...overrides,
  };
}

describe('Check-in completion rate and IST streak stats', () => {
  it('computes completion rate, IST day streak, best streak, and honest run', () => {
    // Now = 2026-12-17 15:00 IST
    const now = new Date('2026-12-17T09:30:00.000Z');
    const items: CheckinItem[] = [
      makeCheckin({ id: '1', status: 'done', scheduled_for: '2026-12-17T04:00:00.000Z' }), // Dec 17 IST
      makeCheckin({ id: '2', status: 'done', scheduled_for: '2026-12-16T04:00:00.000Z' }), // Dec 16 IST
      makeCheckin({ id: '3', status: 'skipped', scheduled_for: '2026-12-15T12:00:00.000Z', skip_reason: 'Tired' }), // Dec 15 IST
      makeCheckin({ id: '4', status: 'unanswered', scheduled_for: '2026-12-14T10:00:00.000Z' }), // Dec 14 IST
      makeCheckin({ id: '5', status: 'done', scheduled_for: '2026-12-10T04:00:00.000Z' }), // Dec 10 IST
      makeCheckin({ id: '6', status: 'done', scheduled_for: '2026-12-11T04:00:00.000Z' }), // Dec 11 IST
      makeCheckin({ id: '7', status: 'done', scheduled_for: '2026-12-12T04:00:00.000Z' }), // Dec 12 IST
      makeCheckin({ id: '8', status: 'nudged', scheduled_for: '2026-12-17T08:00:00.000Z', resolved_at: null }),
    ];

    const stats = calculateCheckinStats(items, now);
    expect(stats.doneCount).toBe(5);
    expect(stats.skippedCount).toBe(1);
    expect(stats.unansweredCount).toBe(1);
    expect(stats.activeCount).toBe(1);
    expect(stats.totalResolved).toBe(7);
    expect(stats.completionRate).toBe(71); // Math.round(5 / 7 * 100)
    expect(stats.currentStreakDays).toBe(2); // Dec 16 & Dec 17 IST
    expect(stats.bestStreakDays).toBe(3); // Dec 10-12 IST
    expect(stats.currentDoneRun).toBe(2); // Latest 2 resolved checkins are done
  });

  it('keeps streak alive if yesterday IST had a completion and today is still in progress', () => {
    const now = new Date('2026-12-17T09:30:00.000Z'); // Dec 17 IST
    const items: CheckinItem[] = [
      makeCheckin({ id: '1', status: 'done', scheduled_for: '2026-12-16T04:00:00.000Z' }),
      makeCheckin({ id: '2', status: 'done', scheduled_for: '2026-12-15T04:00:00.000Z' }),
    ];
    const stats = calculateCheckinStats(items, now);
    expect(stats.currentStreakDays).toBe(2);
  });
});
