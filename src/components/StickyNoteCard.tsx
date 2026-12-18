import { BellRing, Check, Clock, Pencil, Repeat, RotateCcw, Trash2 } from 'lucide-react';
import { NOTE_COLORS } from '../lib/colors';
import { formatIstDateTime } from '../lib/datetime';
import type { StickyNote } from '../types/database';

interface StickyNoteCardProps {
  note: StickyNote;
  onEdit: (note: StickyNote) => void;
  onToggleDone: (note: StickyNote) => void;
  onDelete: (note: StickyNote) => void;
}

export function StickyNoteCard({ note, onEdit, onToggleDone, onDelete }: StickyNoteCardProps) {
  const palette = NOTE_COLORS[note.color] || NOTE_COLORS.butter;
  const wasDispatched =
    note.repeat_type === 'none' &&
    Boolean(note.reminder_at) &&
    Boolean(note.reminder_dispatched_at) &&
    new Date(note.reminder_dispatched_at!).getTime() >= new Date(note.reminder_at!).getTime();

  return (
    <article
      className={`group relative flex flex-col justify-between rounded-2xl border p-4 pt-6 transition sticky-shadow ${palette.cardBg} ${palette.cardBorder} ${
        note.is_done ? 'opacity-65' : ''
      }`}
    >
      {/* Top sticky-tape accent */}
      <div
        className={`absolute left-1/2 top-0 h-3.5 w-16 -translate-x-1/2 -translate-y-1/2 rounded-sm ${palette.tapeBg} backdrop-blur-sm`}
      />

      <div>
        <div className="flex items-start justify-between gap-2">
          <h3
            className={`text-base font-bold leading-snug text-slate-900 break-words ${
              note.is_done ? 'line-through decoration-slate-600/70 decoration-2' : ''
            }`}
          >
            {note.title}
          </h3>
          <button
            type="button"
            onClick={() => onToggleDone(note)}
            title={note.is_done ? 'Reopen note' : 'Mark note done'}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
              note.is_done
                ? 'border-emerald-700 bg-emerald-600 text-white'
                : 'border-slate-900/20 bg-white/70 text-slate-700 hover:bg-white'
            }`}
          >
            {note.is_done ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
          </button>
        </div>

        {note.body.trim() && (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800/90 break-words">
            {note.body}
          </p>
        )}
      </div>

      <div className="mt-4 space-y-2.5 border-t border-slate-900/10 pt-3">
        {note.reminder_at && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-800">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white/65 px-2 py-1">
              <BellRing className="h-3.5 w-3.5 text-slate-700" />
              <span>{formatIstDateTime(note.reminder_at)} IST</span>
            </span>

            {note.repeat_type !== 'none' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/65 px-2 py-1 capitalize">
                <Repeat className="h-3 w-3" />
                {note.repeat_type}
              </span>
            )}

            <span className="inline-flex items-center gap-1 rounded-lg bg-white/55 px-2 py-1">
              <Clock className="h-3 w-3" />
              +{note.checkin_delay_minutes}m check-in
            </span>

            {wasDispatched && (
              <span className="rounded-lg bg-slate-900/10 px-2 py-1 text-[11px] font-semibold text-slate-700">
                Reminded
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-slate-700">
          <button
            type="button"
            onClick={() => onToggleDone(note)}
            className="font-semibold hover:underline"
          >
            {note.is_done ? 'Reopen note' : 'Mark done'}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onEdit(note)}
              title="Edit note"
              className="rounded-lg p-1.5 text-slate-700 transition hover:bg-white/60 hover:text-slate-900"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(note)}
              title="Delete note"
              className="rounded-lg p-1.5 text-slate-700 transition hover:bg-rose-500/20 hover:text-rose-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
