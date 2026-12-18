import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, Clock, SkipForward, X } from 'lucide-react';
import {
  formatIstDateTime,
  fromIstDateTimeLocalValue,
  getQuickSnoozeIso,
  toIstDateTimeLocalValue,
} from '../lib/datetime';
import type { CheckinItem } from '../types/database';

export type InitialCheckinChoice = 'choose' | 'yes_done' | 'not_yet' | 'skip';

interface CheckinModalProps {
  checkin: CheckinItem | null;
  initialChoice: InitialCheckinChoice;
  onClose: () => void;
  onRespond: (
    checkinId: string,
    payload:
      | { answer: 'done' }
      | { answer: 'not_yet'; snoozeUntil: string }
      | { answer: 'skip'; skipReason: string },
  ) => Promise<void>;
}

const SKIP_PRESETS = ['Low energy / tired', 'Got urgent work', 'Not needed today', 'Rescheduled'];

export function CheckinModal({
  checkin,
  initialChoice,
  onClose,
  onRespond,
}: CheckinModalProps) {
  const [step, setStep] = useState<'choose' | 'not_yet' | 'skip'>('choose');
  const [snoozeLocal, setSnoozeLocal] = useState('');
  const [skipReason, setSkipReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!checkin) return;
    setError(null);
    setSkipReason('');
    setSnoozeLocal(toIstDateTimeLocalValue(getQuickSnoozeIso('30m')));
    if (initialChoice === 'not_yet') {
      setStep('not_yet');
    } else if (initialChoice === 'skip') {
      setStep('skip');
    } else {
      setStep('choose');
    }
  }, [checkin, initialChoice]);

  if (!checkin) return null;

  async function handleDone() {
    if (!checkin) return;
    setError(null);
    setSubmitting(true);
    try {
      await onRespond(checkin.id, { answer: 'done' });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save response');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSnoozeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checkin) return;
    setError(null);

    const iso = fromIstDateTimeLocalValue(snoozeLocal);
    if (!iso || new Date(iso).getTime() <= Date.now()) {
      setError('Pick a future date and time in IST.');
      return;
    }

    setSubmitting(true);
    try {
      await onRespond(checkin.id, { answer: 'not_yet', snoozeUntil: iso });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reschedule check-in');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSkipSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checkin) return;
    setError(null);

    if (!skipReason.trim()) {
      setError('Be honest — tell me why you are skipping this task.');
      return;
    }

    setSubmitting(true);
    try {
      await onRespond(checkin.id, { answer: 'skip', skipReason: skipReason.trim() });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record skip');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-[#FFFDF7] p-6 shadow-2xl sm:rounded-3xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <span className="inline-block rounded-full bg-amber-200 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
              Honest Check-in
            </span>
            <p className="mt-1 text-xs text-slate-500">
              Scheduled: {formatIstDateTime(checkin.scheduled_for)} IST
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-100/80 p-4">
          <p className="text-sm font-medium leading-relaxed text-slate-900">
            Be honest, did you really complete{' '}
            <span className="font-extrabold underline decoration-amber-500 decoration-2">
              {checkin.task_title}
            </span>
            ? Don&apos;t cheat me, it&apos;s all for your future, bro.
          </p>
        </div>

        {step === 'choose' && (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDone}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-5 w-5" />
              {submitting ? 'Saving...' : 'Yes, done'}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setError(null);
                setStep('not_yet');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-100 px-4 py-3 text-sm font-bold text-amber-950 transition hover:bg-amber-200"
            >
              <Clock className="h-5 w-5" />
              Not yet (remind me again)
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setError(null);
                setStep('skip');
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <SkipForward className="h-5 w-5" />
              Skip (tell me why)
            </button>
          </div>
        )}

        {step === 'not_yet' && (
          <form onSubmit={handleSnoozeSubmit} className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                When should I remind you again? (IST)
              </p>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {[
                  { id: '15m', label: '+15 min' },
                  { id: '30m', label: '+30 min' },
                  { id: '1h', label: '+1 hour' },
                  { id: 'tonight_9pm', label: 'Tonight 9 PM' },
                  { id: 'tomorrow_9am', label: 'Tomorrow 9 AM' },
                ].map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setSnoozeLocal(
                        toIstDateTimeLocalValue(
                          getQuickSnoozeIso(
                            preset.id as '15m' | '30m' | '1h' | 'tonight_9pm' | 'tomorrow_9am',
                          ),
                        ),
                      )
                    }
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                required
                value={snoozeLocal}
                onChange={(e) => setSnoozeLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep('choose')}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? 'Scheduling...' : 'Remind Me Then'}
              </button>
            </div>
          </form>
        )}

        {step === 'skip' && (
          <form onSubmit={handleSkipSubmit} className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                Why are you skipping this?
              </p>
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {SKIP_PRESETS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSkipReason(reason)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                required
                value={skipReason}
                onChange={(e) => setSkipReason(e.target.value)}
                placeholder="Write the honest reason..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep('choose')}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Confirm Skip'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
