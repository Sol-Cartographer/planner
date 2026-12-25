/**
 * Cuts a published calendar, the text behind an `.ics` address, into its events.
 *
 * Other people write what is in it: anyone can send an invitation. So of each event only the lines
 * are read that say when it is, what it is called and whether it is still on; they are only ever
 * used as plain words; and what cannot be read is left out without costing the rest. Nothing from a
 * calendar is logged or put in an error message, not even the library's errors, which quote it.
 */

import ICAL from 'ical.js';

import { deviceZone, utc, zoneFinder } from './zones.ts';
import type { Written, Zone } from './zones.ts';

/** One event as the calendar gives it. A repeating one is a single event with its rules. */
export interface CalendarEvent {
  /** The same for a repeating event and for the occurrences of it that were changed. */
  uid: string;
  title: string;
  isCancelled: boolean;
  start: Written;
  end: Written | null;
  duration: ICAL.Duration | null;
  rules: readonly ICAL.Recur[];
  /** Starts that come on top of what the rules give. */
  added: readonly Written[];
  /** Starts that are taken out again. */
  removed: readonly Written[];
  /** The start that this one stands in for, when it is a single changed occurrence of a repeating event. */
  replaces: Written | null;
}

/** The lines of one event under their names, in capitals. */
type Lines = ReadonlyMap<string, readonly string[]>;

/** Finds a zone by the name the calendar gives it. */
type ZoneNamed = (name: string) => Zone;

/** What an event without a title is called, as calendars that hide their titles call it themselves. */
const UNTITLED = 'Busy';

/** What a web page writes for a character that means something in HTML. Systems that send invitations leave them in titles. */
const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&#039;': "'",
  '&nbsp;': ' ',
};

// Some calendars write a day without saying that it is only a day (`VALUE=DATE`), which the library refuses unless told.
ICAL.design.strict = false;

/** The events in the text of a calendar. `lastYear` is the last year whose clock changes matter. */
export function eventsIn(text: string, lastYear: number): CalendarEvent[] {
  const lines = unfolded(text);
  const zoneNamed = zoneFinder(zoneDefinitions(lines), lastYear);
  return blocksNamed('VEVENT', lines).flatMap((block) => readEvent(linesByName(block), zoneNamed) ?? []);
}

/** The lines of a calendar. A long one is folded: what follows a line break and a space still belongs to it. */
function unfolded(text: string): string[] {
  return text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

/**
 * What is inside each block of this kind, as lines. The library is given one block, or one line, at
 * a time, because it gives up on everything it is given at the first line it cannot read. A block
 * that is never closed is left out.
 */
function blocksNamed(name: string, lines: readonly string[]): string[][] {
  const opening = new RegExp(`^BEGIN:${name}\\s*$`, 'i');
  const closing = new RegExp(`^END:${name}\\s*$`, 'i');
  const blocks: string[][] = [];
  let block: string[] | null = null;
  for (const line of lines) {
    if (opening.test(line)) {
      block = [];
    } else if (closing.test(line)) {
      if (block !== null) blocks.push(block);
      block = null;
    } else {
      block?.push(line);
    }
  }
  return blocks;
}

function zoneDefinitions(lines: readonly string[]): string[] {
  return blocksNamed('VTIMEZONE', lines).map((block) => ['BEGIN:VTIMEZONE', ...block, 'END:VTIMEZONE'].join('\n'));
}

/**
 * An event's own lines by name. A block inside it, such as an alarm, has lines of the same names
 * that say nothing about the event.
 */
function linesByName(block: readonly string[]): Lines {
  const lines = new Map<string, string[]>();
  let depth = 0;
  for (const line of block) {
    const name = line.replace(/[:;].*/s, '').toUpperCase();
    if (name === 'BEGIN') depth += 1;
    else if (name === 'END') depth -= 1;
    else if (depth === 0) addUnder(lines, name, line);
  }
  return lines;
}

/** Puts a value with the others under its key. */
export function addUnder<T>(groups: Map<string, T[]>, key: string, value: T): void {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, [value]);
  else group.push(value);
}

/** The event these lines make, or null when it has no start that can be read. */
function readEvent(lines: Lines, zoneNamed: ZoneNamed): CalendarEvent | null {
  // A time without a zone is the device's own, except that the other times of an event follow its start.
  const start = timesOf(lines, 'DTSTART', zoneNamed, deviceZone)[0];
  if (start === undefined) return null;
  const times = (name: string): Written[] => timesOf(lines, name, zoneNamed, start.zone);
  return {
    uid: textOf(lines, 'UID'),
    title: plainTitle(textOf(lines, 'SUMMARY')),
    isCancelled: textOf(lines, 'STATUS').trim().toUpperCase() === 'CANCELLED',
    start,
    end: times('DTEND')[0] ?? null,
    duration: valuesOf(lines, 'DURATION').find((value) => value instanceof ICAL.Duration) ?? null,
    rules: valuesOf(lines, 'RRULE').filter((value) => value instanceof ICAL.Recur),
    added: times('RDATE'),
    removed: times('EXDATE'),
    replaces: times('RECURRENCE-ID')[0] ?? null,
  };
}

/** Reads each line of this name on its own. One with a slip in it is as good as absent. */
function readLines<T>(lines: Lines, name: string, read: (line: ICAL.Property) => T[]): T[] {
  return (lines.get(name) ?? []).flatMap((line) => {
    try {
      return read(ICAL.Property.fromString(line));
    } catch {
      return [];
    }
  });
}

function valuesOf(lines: Lines, name: string): unknown[] {
  return readLines(lines, name, (line) => line.getValues());
}

function textOf(lines: Lines, name: string): string {
  return String(valuesOf(lines, name)[0] ?? '');
}

/**
 * The times on the lines of this name. `unnamed` is the zone of one that names none. A time that was
 * added can come with a length of its own, which is not used: the event has one already.
 */
function timesOf(lines: Lines, name: string, zoneNamed: ZoneNamed, unnamed: Zone): Written[] {
  return readLines(lines, name, (line) => {
    const zoneName = line.getFirstParameter('tzid');
    return line.getValues().map((value: ICAL.Time | ICAL.Period) => {
      const shown = value instanceof ICAL.Period ? value.start : value;
      if (shown.zone === ICAL.Timezone.utcTimezone) return { shown, zone: utc };
      return { shown, zone: zoneName === undefined ? unnamed : zoneNamed(zoneName) };
    });
  });
}

/** A title as plain words on one line, without what the system it came from left in it. */
function plainTitle(text: string): string {
  const plain = text
    .replace(/\\(?=[,;:"'])/g, '')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#0?39);/g, (escape) => HTML_ESCAPES[escape] ?? escape)
    .replace(/\s+/g, ' ')
    .trim();
  return plain === '' ? UNTITLED : plain;
}
