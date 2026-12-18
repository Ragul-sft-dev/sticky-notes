import { FormEvent, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { NOTE_COLOR_LIST } from '../lib/colors';
import {
  fromIstDateTimeLocalValue,
  getDefaultIstReminderLocal,
  toIstDateTimeLocalValue,
} from '../lib/datetime';
import type { NoteColor, RepeatType, StickyNote } from '../types/database';

export interface NoteFormValues {
  title: string;
  body: string;
  color: NoteColor;
  reminder_at: string | null;
  repeat_type: RepeatType;
  checkin_delay_minutes: number;
}

interface NoteModalProps {
  isOpen: boolean;
  editingNote: StickyNote | null;
  onClose: () => void;
  onSave: (values: NoteFormValues) => Promise<void>;
}

const DELAY_PRESETS = [
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '1 hour', minutes: 60 },
  { label: '2 hours', minutes: 120 },
  { label: '4 hours', minutes: 240 },
];

export function NoteModal({ isOpen, editingNote, onClose, onSave }: NoteModalProps) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [color, setColor] = useState<NoteColor>('butter');
  const [hasReminder, setHasReminder] = useState(true);
  const [reminderLocal, setReminderLocal] = useState(getDefaultIstReminderLocal());
  const [repeatType, setRepeatType] = useState<RepeatType>('none');
  const [delayMinutes, setDelayMinutes] = useState(60);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingNote) {
      setTitle(editingNote.title);
      setBody(editingNote.body);
      setColor(editingNote.color);
      setHasReminder(Boolean(editingNote.reminder_at));
      setReminderLocal(
        editingNote.reminder_at
          ? toIstDateTimeLocalValue(editingNote.reminder_at)
          : getDefaultIstReminderLocal(),
      );
      setRepeatType(editingNote.repeat_type);
      setDelayMinutes(editingNote.checkin_delay_minutes || 60);
    } else {
      setTitle('');
      setBody('');
      setColor('butter');
      setHasReminder(true);
      setReminderLocal(getDefaultIstReminderLocal());
      setRepeatType('none');
      setDelayMinutes(60);
    }
  }, [isOpen, editingNote]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a task or note title.');
      return;
    }

    let reminderIso: string | null = null;
    if (hasReminder) {
      reminderIso = fromIstDateTimeLocalValue(reminderLocal);
      if (!reminderIso) {
        setError('Please pick a valid reminder date and time (IST).');
        return;
      }
    }

    const clampedDelay = Math.max(1, Math.min(1440, Math.round(Number(delayMinutes) || 60)));

    setSaving(true);
    try {
      await onSave({
        title: trimmedTitle,
        body: body.trim(),
        color,
        reminder_at: reminderIso,
        repeat_type: hasReminder ? repeatType : 'none',
        checkin_delay_minutes: clampedDelay,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[#FFFDF7] p-6 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">
            {editingNote ? 'Edit Sticky Note' : 'New Sticky Note'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Task / Note Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Finish workout, Pay electricity bill"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-300/50"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Extra Details (optional)
            </label>
            <textarea
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Any context for your future self..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-300/50"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Note Colour
            </label>
            <div className="flex flex-wrap gap-2">
              {NOTE_COLOR_LIST.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.id)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    color === c.id
                      ? 'border-slate-900 ring-2 ring-slate-900/20 ' + c.swatchBg
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-3 w-3 rounded-full ${c.dotBg}`} />
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Bell className="h-4 w-4 text-amber-600" />
                Schedule Reminder &amp; Check-in (IST)
              </span>
              <input
                type="checkbox"
                checked={hasReminder}
                onChange={(e) => setHasReminder(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-slate-900"
              />
            </label>

            {hasReminder && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Date &amp; Time (Asia/Kolkata)
                    </label>
                    <input
                      type="datetime-local"
                      required={hasReminder}
                      value={reminderLocal}
                      onChange={(e) => setReminderLocal(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Repeat
                    </label>
                    <select
                      value={repeatType}
                      onChange={(e) => setRepeatType(e.target.value as RepeatType)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500"
                    >
                      <option value="none">No repeat (one-time)</option>
                      <option value="daily">Daily (same IST time)</option>
                      <option value="weekly">Weekly (same day &amp; IST time)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">
                    Honest check-in delay after reminder
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {DELAY_PRESETS.map((preset) => (
                      <button
                        key={preset.minutes}
                        type="button"
                        onClick={() => setDelayMinutes(preset.minutes)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          delayMinutes === preset.minutes
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={delayMinutes}
                        onChange={(e) => setDelayMinutes(Number(e.target.value))}
                        className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                      <span className="text-xs text-slate-500">min</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingNote ? 'Save Changes' : 'Create Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
