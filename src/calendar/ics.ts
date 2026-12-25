/**
 * What a published calendar holds on some days, in the device's own time.
 *
 * The text is cut into events first (`events.ts`), and here each event is laid on the days it is on:
 * with every occurrence of a repeating one, less the ones that were taken out or changed, and with
 * whatever goes on past midnight as a part for each day.
 */

import ICAL from 'ical.js';

import { addDays, daysBetween, toDay } from '../core/dates.ts';
import type { Appointment, Day, Outside } from '../core/types.ts';
import { addUnder, eventsIn } from './events.ts';
import type { CalendarEvent } from './events.ts';
import { repeatsBetween } from './repeats.ts';
import { dayShown, momentOf, utc } from './zones.ts';
import type { Written } from './zones.ts';

const MS_PER_SECOND = 1000;
const SECONDS_PER_DAY = 24 * 60 * 60;
const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** The clocks of two zones can be more than a day apart, so events are looked for this many days further out. */
const ZONE_MARGIN_DAYS = 2;

/** An event counts as going on for a century at most. Some are written to end in the year 9999, to say that they do not. */
const LONGEST_EVENT_DAYS = 100 * 366;

const NOTHING: Outside = { appointments: [], allDay: [] };

/** The text is something else: nothing at all, or the page of a site that wants the person to sign in. */
export class NotACalendar extends Error {
  override name = 'NotACalendar';
}

/**
 * Whether a text is a calendar, and all of it. One that was cut off on its way has lost events
 * without saying so, and that is worse than none.
 */
export function isCalendar(text: string): boolean {
  return /^\uFEFF?BEGIN:VCALENDAR[ \t]*$/im.test(text) && /^END:VCALENDAR[ \t]*$/im.test(text);
}

/**
 * What the calendar in this text holds on these days (inclusive), in the device's own time zone.
 * Text that is not a calendar throws `NotACalendar`.
 */
export function outsideFromIcs(text: string, from: Day, to: Day): Outside {
  if (!isCalendar(text)) throw new NotACalendar('This is not a calendar.');
  const events = eventsIn(text, Number(to.slice(0, 4)) + 1);
  const replaced = replacedStarts(events);
  return together(
    events.map((event) => {
      try {
        return onDays(event, replaced.get(event.uid) ?? [], from, to);
      } catch {
        // An event that makes no sense after all is left out, and the others do not suffer for it.
        return NOTHING;
      }
    }),
  );
}

/** Several calendars, or parts of one, as one: in order of day, time and title, and what is there twice only once. */
export function together(parts: readonly Outside[]): Outside {
  return {
    appointments: onceEach(parts.flatMap((part) => part.appointments)).sort(
      (a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title),
    ),
    allDay: onceEach(parts.flatMap((part) => part.allDay)).sort(
      (a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title),
    ),
  };
}

function onceEach<T>(things: readonly T[]): T[] {
  return [...new Map(things.map((thing) => [JSON.stringify(thing), thing])).values()];
}

/** The starts that changed occurrences stand in for, under the uid of the event they belong to. */
function replacedStarts(events: readonly CalendarEvent[]): Map<string, Written[]> {
  const replaced = new Map<string, Written[]>();
  for (const { uid, replaces } of events) {
    if (replaces !== null) addUnder(replaced, uid, replaces);
  }
  return replaced;
}

/** What one event puts on these days. `replaced` are the starts that other events stand in for. */
function onDays(event: CalendarEvent, replaced: readonly Written[], from: Day, to: Day): Outside {
  if (event.isCancelled) return NOTHING;
  const first = addDays(from, -(daysCovered(event) + ZONE_MARGIN_DAYS));
  const last = addDays(to, ZONE_MARGIN_DAYS);
  const starts = event.replaces === null ? startsOf(event, replaced, first, last) : [event.start];

  // Most events are nowhere near these days, and nothing more is worked out for those.
  if (starts.length === 0) return NOTHING;
  if (event.start.shown.isDate) {
    return { appointments: [], allDay: starts.flatMap((start) => allDayFrom(event, start, from, to)) };
  }
  const length = lengthOf(event);
  return {
    appointments: starts.flatMap((start) => appointmentsFrom(event.title, momentOf(start), length, from, to)),
    allDay: [],
  };
}

/**
 * When an event starts, on the days from `first` to `last` as its own clock shows them.
 *
 * What was taken out is left out here and not by the library, which misses a start that was taken
 * out when the one before it was taken out twice, or was never there.
 */
function startsOf(event: CalendarEvent, replaced: readonly Written[], first: Day, last: Day): Written[] {
  const { start, rules, added, removed } = event;
  const isAllDay = start.shown.isDate;
  const isNear = ({ shown }: Written): boolean => dayShown(shown) >= first && dayShown(shown) <= last;

  const planned = rules.length === 0 ? [start] : rules.flatMap((rule) => startsBy(rule, start, first, last));
  // A start is known by its moment, or by its day alone when it or what takes it out has no clock time.
  const gone = new Set(
    [...removed, ...replaced]
      .filter(isNear)
      .map((time) => (isAllDay || time.shown.isDate ? dayShown(time.shown) : momentOf(time))),
  );
  return [...planned, ...added]
    .filter(isNear)
    .filter((time) => !gone.has(dayShown(time.shown)) && (isAllDay || !gone.has(momentOf(time))));
}

/**
 * The starts one rule gives. The first start of the event counts even when the rule would not give
 * it, since that is where somebody put it. But not when the rule ended before it: that is the shell
 * left behind by a series that was changed from its first day on.
 */
function startsBy(rule: ICAL.Recur, start: Written, first: Day, last: Day): Written[] {
  const repeats = repeatsBetween(rule, start.shown, first, last).map((shown) => ({ shown, zone: start.zone }));
  return [start, ...repeats].filter((time) => !isPastEnd(time, rule.until));
}

/** Whether a start comes after the end its rule sets. An end that is only a day takes in all of that day. */
function isPastEnd({ shown, zone }: Written, until: ICAL.Time | null): boolean {
  if (until === null) return false;
  if (until.isDate || shown.isDate) return dayShown(shown) > dayShown(until);
  const end = until.zone === ICAL.Timezone.utcTimezone ? utc(until) : zone(until);
  return zone(shown) > end;
}

/** How long an event with a clock time lasts, in milliseconds, up to a limit; 0 when the calendar does not say. */
function lengthOf({ start, end, duration }: CalendarEvent): number {
  const length = end === null ? (duration?.toSeconds() ?? 0) * MS_PER_SECOND : momentOf(end) - momentOf(start);
  return Math.min(Math.max(0, length), LONGEST_EVENT_DAYS * MS_PER_DAY);
}

/** How many days an event covers, up to a limit. The end of one that lasts all day is written as the day after its last. */
function daysCovered({ start, end, duration }: CalendarEvent): number {
  const days =
    end === null
      ? Math.ceil((duration?.toSeconds() ?? 0) / SECONDS_PER_DAY)
      : daysBetween(dayShown(start.shown), dayShown(end.shown));
  return Math.min(Math.max(1, days), LONGEST_EVENT_DAYS);
}

function allDayFrom(event: CalendarEvent, start: Written, from: Day, to: Day): Array<{ day: Day; title: string }> {
  const firstDay = dayShown(start.shown);
  const lastDay = addDays(firstDay, daysCovered(event) - 1);
  return daysWithin(firstDay, lastDay, from, to).map((day) => ({ day, title: event.title }));
}

/**
 * An event with a clock time as appointments, one for each day it is on. The minutes are those the
 * clock on the wall counts, as in the day plan, so that the time plus the minutes is always the time
 * it ends, also on the night the clocks change.
 */
function appointmentsFrom(title: string, moment: number, length: number, from: Day, to: Day): Appointment[] {
  const begins = new Date(moment);
  const ends = new Date(moment + length);
  const firstDay = toDay(begins);
  const lastDay = toDay(ends);
  return daysWithin(firstDay, lastDay, from, to).flatMap((day) => {
    const start = day === firstDay ? minuteOf(begins) : 0;
    const end = day === lastDay ? minuteOf(ends) : MINUTES_PER_DAY;
    const minutes = end - start;
    // What ends at midnight is not on the day that begins there.
    if (day !== firstDay && minutes === 0) return [];
    return [{ day, time: clockTime(start), title, minutes: minutes > 0 ? minutes : null }];
  });
}

/** The days from `firstDay` to `lastDay` that are also among those from `from` to `to`. */
function daysWithin(firstDay: Day, lastDay: Day, from: Day, to: Day): Day[] {
  const days: Day[] = [];
  const end = lastDay < to ? lastDay : to;
  for (let day = firstDay > from ? firstDay : from; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

function minuteOf(date: Date): number {
  return date.getHours() * MINUTES_PER_HOUR + date.getMinutes();
}

function clockTime(minute: number): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(Math.floor(minute / MINUTES_PER_HOUR))}:${pad(minute % MINUTES_PER_HOUR)}`;
}
