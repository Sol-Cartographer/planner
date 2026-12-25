import { minuteOfDay } from './alerts.ts';
import type { Appointment, Day } from './types.ts';

/**
 * How long until the next fixed thing today.
 *
 * Time blindness is not knowing how much room there is. One quiet line, "2 h
 * 10 min until Lunch with Sam", gives the day an edge without showing a clock
 * to watch.
 */

export interface Anchor {
  /** Minutes from now until it starts. */
  minutes: number;
  title: string;
  /** `HH:MM`. */
  time: string;
}

const HARD_STOP_TITLE = 'your hard stop';

/** The next appointment still ahead today, or the hard stop when no appointment is; null once both have passed. */
export function nextAnchor(
  appointments: readonly Appointment[],
  hardStop: string,
  day: Day,
  now: number,
): Anchor | null {
  const ahead = appointments
    .filter((appointment) => appointment.day === day)
    .map((appointment) => ({ at: minuteOfDay(appointment.time), title: appointment.title, time: appointment.time }))
    .filter((entry): entry is { at: number; title: string; time: string } => entry.at !== null && entry.at > now)
    .sort((a, b) => a.at - b.at);

  const next = ahead[0];
  if (next) return { minutes: next.at - now, title: next.title, time: next.time };

  const stop = minuteOfDay(hardStop);
  return stop !== null && stop > now ? { minutes: stop - now, title: HARD_STOP_TITLE, time: hardStop } : null;
}

/** `25 min`, `2 h`, `2 h 10 min`. */
export function spanText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** `25 min until Team call (09:30)`, `2 h 10 min until your hard stop (17:30)`. */
export function anchorText({ minutes, title, time }: Anchor): string {
  return `${spanText(minutes)} until ${title} (${time})`;
}
