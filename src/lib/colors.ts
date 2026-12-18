import type { NoteColor } from '../types/database';

export interface NoteColorMeta {
  id: NoteColor;
  label: string;
  cardBg: string;
  cardBorder: string;
  tapeBg: string;
  swatchBg: string;
  dotBg: string;
}

export const NOTE_COLORS: Record<NoteColor, NoteColorMeta> = {
  butter: {
    id: 'butter',
    label: 'Butter',
    cardBg: 'bg-amber-200/95',
    cardBorder: 'border-amber-300',
    tapeBg: 'bg-amber-400/45',
    swatchBg: 'bg-amber-300',
    dotBg: 'bg-amber-400',
  },
  mint: {
    id: 'mint',
    label: 'Mint',
    cardBg: 'bg-emerald-200/95',
    cardBorder: 'border-emerald-300',
    tapeBg: 'bg-emerald-400/40',
    swatchBg: 'bg-emerald-300',
    dotBg: 'bg-emerald-400',
  },
  sky: {
    id: 'sky',
    label: 'Sky',
    cardBg: 'bg-sky-200/95',
    cardBorder: 'border-sky-300',
    tapeBg: 'bg-sky-400/40',
    swatchBg: 'bg-sky-300',
    dotBg: 'bg-sky-400',
  },
  peach: {
    id: 'peach',
    label: 'Peach',
    cardBg: 'bg-orange-200/95',
    cardBorder: 'border-orange-300',
    tapeBg: 'bg-orange-400/40',
    swatchBg: 'bg-orange-300',
    dotBg: 'bg-orange-400',
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    cardBg: 'bg-violet-200/95',
    cardBorder: 'border-violet-300',
    tapeBg: 'bg-violet-400/40',
    swatchBg: 'bg-violet-300',
    dotBg: 'bg-violet-400',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    cardBg: 'bg-rose-200/95',
    cardBorder: 'border-rose-300',
    tapeBg: 'bg-rose-400/40',
    swatchBg: 'bg-rose-300',
    dotBg: 'bg-rose-400',
  },
};

export const NOTE_COLOR_LIST: NoteColorMeta[] = Object.values(NOTE_COLORS);
