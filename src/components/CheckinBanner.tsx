import { BellRing, Check, Clock, MessageSquareWarning } from 'lucide-react';
import { formatIstDateTime } from '../lib/datetime';
import type { CheckinItem } from '../types/database';
import type { InitialCheckinChoice } from './CheckinModal';

interface CheckinBannerProps {
  activeCheckins: CheckinItem[];
  onOpenCheckin: (checkin: CheckinItem, choice?: InitialCheckinChoice) => void;
  onQuickDone: (checkin: CheckinItem) => Promise<void>;
}

export function CheckinBanner({
  activeCheckins,
  onOpenCheckin,
  onQuickDone,
}: CheckinBannerProps) {
  if (activeCheckins.length === 0) return null;

  const nudgedOrDue = activeCheckins.filter((c) => c.status === 'nudged');
  const waitingOrSnoozed = activeCheckins.filter((c) => c.status !== 'nudged');

  return (
    <section className="mb-6 space-y-3">
      {nudgedOrDue.map((item) => (
        <div
          key={item.id}
          className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-100/95 p-4 shadow-sm sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-900">
              <MessageSquareWarning className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide text-amber-900">
                  Check-in waiting {item.nudge_count > 0 ? `· Nudge ${item.nudge_count}/2` : ''}
                </span>
                <span className="text-xs text-slate-600">
                  Scheduled {formatIstDateTime(item.scheduled_for)} IST
                </span>
              </div>
              <p className="mt-0.5 text-sm font-bold text-slate-900">
                Did you complete &ldquo;{item.task_title}&rdquo;?
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickDone(item)}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Check className="h-3.5 w-3.5" />
              Yes, done
            </button>
            <button
              type="button"
              onClick={() => onOpenCheckin(item, 'not_yet')}
              className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-amber-50"
            >
              Not yet
            </button>
            <button
              type="button"
              onClick={() => onOpenCheckin(item, 'skip')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Skip
            </button>
          </div>
        </div>
      ))}

      {waitingOrSnoozed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-white/80 px-4 py-2.5 text-xs text-slate-700">
          <div className="flex items-center gap-2">
            {waitingOrSnoozed[0].status === 'snoozed' ? (
              <Clock className="h-4 w-4 text-amber-600" />
            ) : (
              <BellRing className="h-4 w-4 text-amber-600" />
            )}
            <span>
              <strong>{waitingOrSnoozed.length}</strong> upcoming check-in
              {waitingOrSnoozed.length > 1 ? 's' : ''} (next:{' '}
              <strong>{waitingOrSnoozed[0].task_title}</strong> at{' '}
              {formatIstDateTime(waitingOrSnoozed[0].next_checkin_at)} IST)
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenCheckin(waitingOrSnoozed[0], 'choose')}
            className="font-bold text-amber-800 hover:underline"
          >
            Answer early
          </button>
        </div>
      )}
    </section>
  );
}
