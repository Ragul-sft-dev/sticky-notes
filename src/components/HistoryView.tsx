import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Clock, Flame, HelpCircle, SkipForward, TrendingUp } from 'lucide-react';
import { NOTE_COLORS } from '../lib/colors';
import { formatIstDateTime } from '../lib/datetime';
import { calculateCheckinStats } from '../lib/stats';
import type { CheckinItem, CheckinStatus } from '../types/database';
import type { InitialCheckinChoice } from './CheckinModal';

interface HistoryViewProps {
  checkins: CheckinItem[];
  onOpenCheckin: (checkin: CheckinItem, choice?: InitialCheckinChoice) => void;
}

type HistoryFilter = 'all' | 'done' | 'skipped' | 'unanswered' | 'active';

function statusBadge(status: CheckinStatus) {
  switch (status) {
    case 'done':
      return {
        label: 'Done',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        Icon: CheckCircle2,
      };
    case 'skipped':
      return {
        label: 'Skipped',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
        Icon: SkipForward,
      };
    case 'unanswered':
      return {
        label: 'Unanswered',
        className: 'bg-rose-100 text-rose-800 border-rose-200',
        Icon: HelpCircle,
      };
    default:
      return {
        label: status === 'snoozed' ? 'Snoozed' : status === 'nudged' ? 'Waiting answer' : 'Scheduled',
        className: 'bg-amber-100 text-amber-900 border-amber-200',
        Icon: Clock,
      };
  }
}

export function HistoryView({ checkins, onOpenCheckin }: HistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const stats = useMemo(() => calculateCheckinStats(checkins), [checkins]);

  const filtered = useMemo(() => {
    return checkins.filter((item) => {
      if (filter === 'all') return true;
      if (filter === 'active') {
        return item.status === 'waiting_checkin' || item.status === 'nudged' || item.status === 'snoozed';
      }
      return item.status === filter;
    });
  }, [checkins, filter]);

  return (
    <div className="space-y-6">
      {/* Stats Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-200 bg-white/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Completion Rate
            </span>
            <TrendingUp className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.completionRate}%</p>
          <p className="mt-1 text-xs text-slate-600">
            {stats.doneCount} done · {stats.skippedCount} skipped · {stats.unansweredCount} unanswered
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              IST Day Streak
            </span>
            <Flame className="h-5 w-5 text-orange-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {stats.currentStreakDays} {stats.currentStreakDays === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Best streak: {stats.bestStreakDays} {stats.bestStreakDays === 1 ? 'day' : 'days'} (Asia/Kolkata)
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-white/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Honest Done Run
            </span>
            <Award className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.currentDoneRun}</p>
          <p className="mt-1 text-xs text-slate-600">
            Consecutive check-ins completed · {stats.activeCount} active
          </p>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-slate-900">Check-in Log</h2>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['done', 'Done'],
              ['skipped', 'Skipped'],
              ['unanswered', 'Unanswered'],
              ['active', 'Active'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? 'bg-slate-900 text-white'
                  : 'border border-amber-200 bg-white text-slate-700 hover:bg-amber-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Log entries */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-amber-300 bg-white/60 p-8 text-center text-sm text-slate-600">
          No check-ins recorded in this category yet. Set a reminder on any sticky note to start tracking!
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const badge = statusBadge(item.status);
            const BadgeIcon = badge.Icon;
            const colorDot = NOTE_COLORS[item.note_color]?.dotBg || 'bg-amber-400';
            const isActive =
              item.status === 'waiting_checkin' ||
              item.status === 'nudged' ||
              item.status === 'snoozed';

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200/80 bg-white/90 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3">
                  <span className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${colorDot}`} />
                  <div>
                    <p className="font-bold text-slate-900">{item.task_title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Reminder: {formatIstDateTime(item.scheduled_for)} IST
                      {item.resolved_at
                        ? ` · Answered: ${formatIstDateTime(item.resolved_at)} IST`
                        : item.next_checkin_at
                          ? ` · Next check-in: ${formatIstDateTime(item.next_checkin_at)} IST`
                          : ''}
                    </p>
                    {item.skip_reason && (
                      <p className="mt-1 text-xs italic text-slate-600">
                        Reason: &ldquo;{item.skip_reason}&rdquo;
                      </p>
                    )}
                    {item.nudge_count > 0 && (
                      <p className="mt-0.5 text-[11px] font-medium text-amber-800">
                        Nudges sent: {item.nudge_count}/2
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => onOpenCheckin(item, 'choose')}
                      className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-amber-300"
                    >
                      Answer
                    </button>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold ${badge.className}`}
                  >
                    <BadgeIcon className="h-3.5 w-3.5" />
                    {badge.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
