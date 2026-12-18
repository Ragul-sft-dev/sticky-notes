import type { CheckinItem } from '../types/database';
import { formatIstDateKey, shiftDateKey } from './datetime';

export interface CheckinStats {
  totalResolved: number;
  doneCount: number;
  skippedCount: number;
  unansweredCount: number;
  activeCount: number;
  completionRate: number;
  currentStreakDays: number;
  bestStreakDays: number;
  currentDoneRun: number;
}

export function calculateCheckinStats(
  checkins: CheckinItem[],
  now: Date = new Date(),
): CheckinStats {
  let doneCount = 0;
  let skippedCount = 0;
  let unansweredCount = 0;
  let activeCount = 0;

  const doneDayKeys = new Set<string>();

  for (const item of checkins) {
    if (item.status === 'done') {
      doneCount += 1;
      const key = formatIstDateKey(item.resolved_at || item.scheduled_for);
      doneDayKeys.add(key);
    } else if (item.status === 'skipped') {
      skippedCount += 1;
    } else if (item.status === 'unanswered') {
      unansweredCount += 1;
    } else {
      activeCount += 1;
    }
  }

  const totalResolved = doneCount + skippedCount + unansweredCount;
  const completionRate =
    totalResolved === 0 ? 0 : Math.round((doneCount / totalResolved) * 100);

  // Current IST Day Streak: consecutive IST calendar days with >= 1 completed check-in.
  // Allows today to be pending as long as yesterday had a completion.
  const todayKey = formatIstDateKey(now);
  const yesterdayKey = shiftDateKey(todayKey, -1);

  let currentStreakDays = 0;
  let cursorKey: string | null = doneDayKeys.has(todayKey)
    ? todayKey
    : doneDayKeys.has(yesterdayKey)
      ? yesterdayKey
      : null;

  while (cursorKey && doneDayKeys.has(cursorKey)) {
    currentStreakDays += 1;
    cursorKey = shiftDateKey(cursorKey, -1);
  }

  // Best IST Day Streak across all recorded history
  const sortedDays = Array.from(doneDayKeys).sort();
  let bestStreakDays = 0;
  let run = 0;
  let prevDay: string | null = null;

  for (const day of sortedDays) {
    if (prevDay && shiftDateKey(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreakDays) {
      bestStreakDays = run;
    }
    prevDay = day;
  }

  // Consecutive resolved check-ins marked 'done' (most recent first)
  const resolvedSorted = checkins
    .filter((c) => c.status === 'done' || c.status === 'skipped' || c.status === 'unanswered')
    .sort((a, b) => {
      const aTime = new Date(a.resolved_at || a.scheduled_for).getTime();
      const bTime = new Date(b.resolved_at || b.scheduled_for).getTime();
      return bTime - aTime;
    });

  let currentDoneRun = 0;
  for (const item of resolvedSorted) {
    if (item.status === 'done') {
      currentDoneRun += 1;
    } else {
      break;
    }
  }

  return {
    totalResolved,
    doneCount,
    skippedCount,
    unansweredCount,
    activeCount,
    completionRate,
    currentStreakDays,
    bestStreakDays,
    currentDoneRun,
  };
}
