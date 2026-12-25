/** How the Day screen and its sheets name days and lengths, what they say of a day, and how tall they draw it. */

import { spanText } from '../core/anchor.ts';
import { addDays, weekdayName } from '../core/dates.ts';
import { CALENDAR_DAYS, MARK_MINUTES, SHORTEST_BLOCK_MINUTES, endMinute, timeOf } from '../core/dayplan.ts';
import type { DayRow } from '../core/dayplan.ts';
import { toCard } from '../core/run.ts';
import type { Day, Task } from '../core/types.ts';
import type { Slot } from './dayactions.ts';
import { progressText } from './format.ts';

/** The lengths offered for a block, in minutes. */
const LENGTHS = [15, 30, 45, 60, 90];

/** The least a thumb needs, in pixels. */
const LEAST_HEIGHT = 44;
const GROWTH = 5;

/** Every day that can be looked at and planned, today first. */
export function calendarDays(today: Day): Day[] {
  return Array.from({ length: CALENDAR_DAYS }, (_, count) => addDays(today, count));
}

/** A day on a key: `Today`, `Tomorrow`, `Sat 26`. */
export function dayName(day: Day, today: Day): string {
  if (day === today) return 'Today';
  if (day === addDays(today, 1)) return 'Tomorrow';
  return `${weekdayName(day).slice(0, 3)} ${Number(day.slice(-2))}`;
}

/** `Thursday 24 December`. */
export function longDate(day: Day): string {
  const date = new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${weekdayName(day)} ${date}`;
}

/** A length on a key: `45`, `1 h`, `1 h 30`. */
export function lengthName(minutes: number): string {
  return spanText(minutes).replace(' min', '');
}

/** The lengths to choose from, with the one chosen among them whatever it is. */
export function lengthChoices(chosen: number | null): number[] {
  const others = LENGTHS.filter((minutes) => minutes !== chosen);
  return chosen === null ? others : [...others, chosen].sort((a, b) => a - b);
}

/** `Today, 14:00 to 14:45`. */
export function slotText(slot: Slot, today: Day): string {
  return `${dayName(slot.day, today)}, ${slot.time} to ${timeOf(endMinute(slot))}`;
}

/** What stands under a task's title: how far along its list is, or its next step while nothing on it is ticked. */
export function taskNote(task: Task, withMinis: boolean): string {
  const isUnderWay = task.miniTasks.some(({ done }) => done);
  const progress = withMinis && isUnderWay ? progressText(task) : null;
  return progress ?? toCard(task, 'main').step;
}

/** Where a row lies from the present minute. On any day but today, which has no such minute, everything lies ahead. */
export type Place = 'behind' | 'on' | 'ahead';

export function placeOf(row: DayRow, now: number | null): Place {
  if (now === null) return 'ahead';
  switch (row.kind) {
    case 'free':
      // Free time is offered from the next five-minute mark on.
      return row.start - now < MARK_MINUTES ? 'on' : 'ahead';
    case 'block':
      if (row.end <= now) return 'behind';
      return row.standing === 'now' ? 'on' : 'ahead';
    case 'appointment':
      if (row.past) return 'behind';
      return row.start <= now ? 'on' : 'ahead';
  }
}

/** How long a row takes, `45 min`, or while it is on when it ends. Empty when nobody has said, or for a task when its length is not to be shown. */
export function lengthOfRow({ kind, start, end }: Exclude<DayRow, { kind: 'free' }>, place: Place, showsTaskLengths: boolean): string {
  if (end === null) return '';
  if (place === 'on') return `until ${timeOf(end)}`;
  return kind === 'appointment' || showsTaskLengths ? spanText(end - start) : '';
}

/** Whether nothing is left of today: no free time, and nothing on or still to come. */
export function isDayOver(rows: readonly DayRow[], now: number | null): boolean {
  return now !== null && rows.every((row) => placeOf(row, now) === 'behind');
}

/** One sentence about a day that is empty, full or over; empty when its rows say enough. */
export function daySentence(rows: readonly DayRow[], now: number | null): string {
  if (isDayOver(rows, now)) return 'Nothing more is asked of today.';
  if (rows.every((row) => row.kind === 'free')) return 'Nothing has a time. An empty day is a good day.';
  return rows.some((row) => row.kind === 'free') ? '' : 'This day has no room left. Nothing more has to fit in it.';
}

/** Said where the starts would be when a day has no room for the length chosen. `stop` is the hard stop once it has passed. */
export function noRoomLine(when: string, { fitsShorter, stop }: { fitsShorter: boolean; stop: string | null }): string {
  if (fitsShorter) return `Nothing that long is free ${when}. Something shorter would fit.`;
  return stop === null ? `Nothing more is free ${when}.` : `Nothing is free ${when} after ${stop}.`;
}

/**
 * How tall a stretch of time is drawn, in pixels. Longer is always taller, but ever more slowly, so that
 * a short block can be pressed and a free afternoon does not push the evening out of sight.
 */
export function rowHeight(minutes: number): number {
  return Math.round(LEAST_HEIGHT + GROWTH * Math.sqrt(Math.max(0, minutes - SHORTEST_BLOCK_MINUTES)));
}
