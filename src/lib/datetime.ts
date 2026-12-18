const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 permanently (India has no DST)

function getIstParts(date: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
} {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    year: String(shifted.getUTCFullYear()),
    month: pad(shifted.getUTCMonth() + 1),
    day: pad(shifted.getUTCDate()),
    hour: pad(shifted.getUTCHours()),
    minute: pad(shifted.getUTCMinutes()),
  };
}

/**
 * Converts a UTC ISO string into "YYYY-MM-DDTHH:mm" in Asia/Kolkata for <input type="datetime-local">.
 */
export function toIstDateTimeLocalValue(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const p = getIstParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Interprets a "YYYY-MM-DDTHH:mm" string as Asia/Kolkata (+05:30) and returns a UTC ISO string.
 */
export function fromIstDateTimeLocalValue(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return null;
  }
  const parsed = new Date(`${trimmed}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Returns "YYYY-MM-DD" in Asia/Kolkata.
 */
export function formatIstDateKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  const p = getIstParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Shifts a "YYYY-MM-DD" calendar key by deltaDays.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  const dt = new Date(utc);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/**
 * Formats an ISO timestamp for display in Asia/Kolkata.
 */
export function formatIstDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Returns default reminder input value (next rounded 15-minute slot in IST, at least 15m from now).
 */
export function getDefaultIstReminderLocal(nowMs = Date.now()): string {
  const target = new Date(nowMs + 30 * 60 * 1000);
  const mins = target.getUTCMinutes();
  const rounded = Math.ceil(mins / 5) * 5;
  target.setUTCMinutes(rounded, 0, 0);
  return toIstDateTimeLocalValue(target.toISOString());
}

/**
 * Computes preset snooze timestamps in Asia/Kolkata.
 */
export function getQuickSnoozeIso(
  preset: '15m' | '30m' | '1h' | 'tonight_9pm' | 'tomorrow_9am',
  nowMs = Date.now(),
): string {
  if (preset === '15m') return new Date(nowMs + 15 * 60 * 1000).toISOString();
  if (preset === '30m') return new Date(nowMs + 30 * 60 * 1000).toISOString();
  if (preset === '1h') return new Date(nowMs + 60 * 60 * 1000).toISOString();

  const todayKey = formatIstDateKey(new Date(nowMs));
  if (preset === 'tonight_9pm') {
    const ninePmToday = new Date(`${todayKey}T21:00:00+05:30`).getTime();
    if (ninePmToday > nowMs + 5 * 60 * 1000) {
      return new Date(ninePmToday).toISOString();
    }
    const tomorrowKey = shiftDateKey(todayKey, 1);
    return new Date(`${tomorrowKey}T21:00:00+05:30`).toISOString();
  }

  const tomorrowKey = shiftDateKey(todayKey, 1);
  return new Date(`${tomorrowKey}T09:00:00+05:30`).toISOString();
}
