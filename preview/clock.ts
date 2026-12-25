import { minuteOfDay } from '../src/core/alerts.ts';

/** How far ahead of the real clock a preview that opens at this `HH:MM` is, in milliseconds. */
export function shiftTo(at: string | null): number {
  const minute = minuteOfDay(at ?? '');
  const realNow = new Date();
  return minute === null ? 0 : new Date(realNow).setHours(0, minute, 0, 0) - realNow.getTime();
}
