import type { Appointment, Day } from './types.ts';

/**
 * Which reminders should fire right now.
 *
 * Focus can only remind while Obsidian is open, so this is asked every half
 * minute with the current time. A reminder whose moment passed while the app
 * was closed is skipped, never sent late: a late "starting now" is worse than
 * none.
 */

export interface Alert {
  /** Identifies this reminder for the day, so it is sent once. */
  key: string;
  title: string;
  body: string;
}

/** How long before an appointment the first reminder comes. */
export const HEADS_UP_MINUTES = 10;

/** A reminder may fire in the minute it is due or the one after, to allow for a slow tick. */
const GRACE_MINUTES = 1;

/** Minutes since midnight for `HH:MM`, or null when the text is not a time. */
export function minuteOfDay(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

function isDue(target: number, now: number): boolean {
  return now >= target && now <= target + GRACE_MINUTES;
}

/**
 * The reminders due at `now` (minutes since midnight) that are not in `sent`.
 * Each appointment gets a heads-up and a "now"; the hard stop gets one.
 */
export function alertsDue(
  appointments: readonly Appointment[],
  hardStop: string,
  day: Day,
  now: number,
  sent: ReadonlySet<string>,
): Alert[] {
  const candidates: Array<{ at: number; alert: Alert }> = [];

  for (const appointment of appointments) {
    const at = minuteOfDay(appointment.time);
    if (appointment.day !== day || at === null) continue;
    const id = `${day} ${appointment.time} ${appointment.title}`;
    candidates.push({
      at: at - HEADS_UP_MINUTES,
      alert: { key: `${id} soon`, title: `In ${HEADS_UP_MINUTES} minutes`, body: appointment.title },
    });
    candidates.push({ at, alert: { key: `${id} now`, title: 'Now', body: appointment.title } });
  }

  const stop = minuteOfDay(hardStop);
  if (stop !== null) {
    candidates.push({
      at: stop,
      alert: { key: `${day} hard stop`, title: 'Hard stop', body: 'Nothing more is asked of today.' },
    });
  }

  return candidates.filter(({ at, alert }) => isDue(at, now) && !sent.has(alert.key)).map(({ alert }) => alert);
}
