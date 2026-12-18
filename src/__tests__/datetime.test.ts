import { describe, expect, it } from 'vitest';
import {
  formatIstDateKey,
  fromIstDateTimeLocalValue,
  getQuickSnoozeIso,
  shiftDateKey,
  toIstDateTimeLocalValue,
} from '../lib/datetime';

describe('Asia/Kolkata datetime helpers', () => {
  it('converts UTC ISO to IST datetime-local input value and back losslessly', () => {
    // 2026-12-17T03:30:00.000Z === 2026-12-17 09:00 AM IST
    const utcIso = '2026-12-17T03:30:00.000Z';
    const localIst = toIstDateTimeLocalValue(utcIso);
    expect(localIst).toBe('2026-12-17T09:00');
    expect(fromIstDateTimeLocalValue(localIst)).toBe(utcIso);
  });

  it('handles midnight crossover in IST accurately', () => {
    // 2026-12-16T20:00:00.000Z === 2026-12-17 01:30 AM IST
    const utcIso = '2026-12-16T20:00:00.000Z';
    expect(formatIstDateKey(utcIso)).toBe('2026-12-17');
    expect(toIstDateTimeLocalValue(utcIso)).toBe('2026-12-17T01:30');
  });

  it('shifts calendar date keys across month and year boundaries', () => {
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('computes tonight 9 PM IST and tomorrow 9 AM IST snooze presets', () => {
    // 2026-12-17 10:00 AM IST = 2026-12-17T04:30:00Z
    const morningIstMs = new Date('2026-12-17T04:30:00.000Z').getTime();
    expect(toIstDateTimeLocalValue(getQuickSnoozeIso('tonight_9pm', morningIstMs))).toBe(
      '2026-12-17T21:00',
    );
    expect(toIstDateTimeLocalValue(getQuickSnoozeIso('tomorrow_9am', morningIstMs))).toBe(
      '2026-12-18T09:00',
    );

    // 2026-12-17 10:00 PM IST -> tonight_9pm rolls to next day 9 PM IST
    const nightIstMs = new Date('2026-12-17T16:30:00.000Z').getTime();
    expect(toIstDateTimeLocalValue(getQuickSnoozeIso('tonight_9pm', nightIstMs))).toBe(
      '2026-12-18T21:00',
    );
  });
});
