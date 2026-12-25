/**
 * Time zones: the moment a time in a calendar stands for.
 *
 * A calendar writes a time the way a clock on the wall shows it and names the zone that wall is in,
 * so 09:00 in Paris has to become a moment before the person's own clock can show it. A zone is
 * looked for in the calendar first, which may say how its clocks change, and then by name among
 * the zones this device knows. A name neither of them knows is taken to mean the device's own time:
 * an appointment at a doubtful hour can still be noticed, one that is missing cannot.
 */

import ICAL from 'ical.js';

import type { Day } from '../core/types.ts';
import { BoundedSteps } from './steps.ts';

/** The moment, in milliseconds as `Date` counts them, at which the clocks of one zone show this time. */
export type Zone = (shown: ICAL.Time) => number;

/** A time as a calendar writes it: what the clock shows, and the zone that clock is in. */
export interface Written {
  shown: ICAL.Time;
  zone: Zone;
}

/** How far ahead of UTC the clocks of a zone are at a moment, in milliseconds. */
type OffsetAt = (moment: number) => number;

/** One change of the clocks as the library works it out: its moment in UTC, and the offset on either side in seconds. */
interface ClockChange {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  prevUtcOffset: number;
  utcOffset: number;
}

const MS_PER_SECOND = 1000;
const MS_PER_DAY = 24 * 60 * 60 * MS_PER_SECOND;

export const utc: Zone = ({ year, month, day, hour, minute, second }) =>
  Date.UTC(year, month - 1, day, hour, minute, second);

/** `Date` treats the hour a clock change skips or repeats just as `zoneFrom` does. */
export const deviceZone: Zone = ({ year, month, day, hour, minute, second }) =>
  new Date(year, month - 1, day, hour, minute, second).getTime();

export function momentOf({ shown, zone }: Written): number {
  return zone(shown);
}

/** The calendar day a written time shows, whatever day it is by then where the person is. */
export function dayShown(shown: ICAL.Time): Day {
  return shown.toString().slice(0, 'YYYY-MM-DD'.length);
}

/**
 * Finds a zone by the name a calendar gives it. The definitions are the `VTIMEZONE` blocks of that
 * calendar, whole; `lastYear` is the last year whose clock changes matter.
 */
export function zoneFinder(definitions: readonly string[], lastYear: number): (name: string) => Zone {
  const defined = new Map(definitions.flatMap(readDefinition));
  const found = new Map<string, Zone>();
  return (name) => {
    const known = found.get(name);
    if (known !== undefined) return known;
    const offsetAt = definedOffsets(defined.get(name), lastYear) ?? offsetsByName(name);
    const zone = offsetAt === null ? deviceZone : zoneFrom(offsetAt);
    found.set(name, zone);
    return zone;
  };
}

/**
 * A zone, given how far ahead of UTC it is at any moment. When the clocks change, an hour is
 * skipped or comes twice; a time within it is read by the offset from before the change, as the
 * calendar standard asks (RFC 5545, section 3.3.5). The library uses the one from after it, which
 * is why it is not asked for the moment itself.
 */
function zoneFrom(offsetAt: OffsetAt): Zone {
  return (shown) => {
    const reading = utc(shown);
    const before = offsetAt(reading - MS_PER_DAY);
    const after = offsetAt(reading + MS_PER_DAY);
    const isPastTheChange = offsetAt(reading - before) !== before && offsetAt(reading - after) === after;
    return reading - (isPastTheChange ? after : before);
  };
}

/** A definition under its name, as an entry for a map; nothing when it cannot be read. */
function readDefinition(text: string): Array<[string, ICAL.Component]> {
  try {
    const definition = ICAL.Component.fromString(text);
    return [[String(definition.getFirstPropertyValue('tzid')), definition]];
  } catch {
    return [];
  }
}

/** The offsets a definition gives; null when there is none, or it does not say how the clocks go. */
function definedOffsets(definition: ICAL.Component | undefined, lastYear: number): OffsetAt | null {
  if (definition === undefined) return null;
  try {
    return offsetsFrom(clockChanges(definition, lastYear));
  } catch {
    return null;
  }
}

/** Every change of the clocks a definition gives up to the end of `lastYear`, newest first. */
function clockChanges(definition: ICAL.Component, lastYear: number): ClockChange[] {
  boundRules(definition);
  const zone = new ICAL.Timezone(definition);
  // The library works the changes out when it is first asked for an offset, as far as the year it is asked about.
  zone.utcOffset(ICAL.Time.fromData({ year: lastYear, month: 12, day: 31 }));
  return [...zone.changes].reverse();
}

/** Has the library follow the rules of a definition, one for summer and one for winter, no further than makes sense. */
function boundRules(definition: ICAL.Component): void {
  for (const season of definition.getAllSubcomponents()) {
    const rule = season.getFirstPropertyValue('rrule');
    if (rule instanceof ICAL.Recur) rule.iterator = (start) => new BoundedSteps({ rule, dtstart: start });
  }
}

/** The offset at any moment, from changes that come newest first; null when there are none to go by. */
function offsetsFrom(newestFirst: readonly ClockChange[]): OffsetAt | null {
  const changes = newestFirst.map(({ year, month, day, hour, minute, second, prevUtcOffset, utcOffset }) => ({
    moment: Date.UTC(year, month - 1, day, hour, minute, second),
    before: prevUtcOffset * MS_PER_SECOND,
    after: utcOffset * MS_PER_SECOND,
  }));
  const oldest = changes.at(-1);
  if (oldest === undefined) return null;
  return (moment) => changes.find((change) => change.moment <= moment)?.after ?? oldest.before;
}

/** The offsets of a zone this device knows, such as `Europe/Paris`; null for a name it does not. */
function offsetsByName(name: string): OffsetAt | null {
  const clock = clockIn(name);
  return clock === null ? null : (moment) => readingOf(clock, moment) - moment;
}

function clockIn(name: string): Intl.DateTimeFormat | null {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: name,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch {
    return null;
  }
}

/** What the clock shows at a moment, as the moment at which a clock on UTC shows the same. */
function readingOf(clock: Intl.DateTimeFormat, moment: number): number {
  const parts = new Map(clock.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
}
