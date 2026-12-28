/**
 * What has to ring while Obsidian is closed, as a list. An Apple shortcut makes reminders of it in Apple's Reminders, which ring
 * by themselves, and then keeps a copy of the list as it has set it: the receipt.
 */

import { dayOf, minuteAt, shortDate, toDay, weekdayName } from './dates.ts';
import { timeOf } from './dayplan.ts';
import { FOCUS_ADDRESS, RINGS_SHORTCUT } from './handoff.ts';
import { plainWords } from './logline.ts';
import { MOST_PINGS, comingUp, moment, wordsAtEnd } from './pings.ts';
import type { PingInput } from './pings.ts';

export interface Ring {
  /** By the clock on the wall: `YYYY-MM-DD HH:MM`. */
  when: string;
  title: string;
  /** Whether it rings until it is stopped, on silent too. */
  alarm: boolean;
  /** Tells this ring from every other, and opens Focus. One that changes in any way has another. */
  link: string;
}

/** What the two files say; null for one that is not there. */
export interface RingFiles {
  list: string | null;
  receipt: string | null;
}

const ABOUT = `Written by Focus. The shortcut “${RINGS_SHORTCUT}” makes reminders of it.`;

const MS_PER_MINUTE = 60 * 1000;

/** The moment of a date, as a ring has it. */
export function clockAt(date: Date): string {
  return moment({ day: toDay(date), time: timeOf(minuteAt(date)) });
}

/** Eight digits that are the same for the same text, and others for any other (FNV-1a, 32 bits). */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function toRing(when: string, line: string, alarm: boolean): Ring {
  const title = plainWords(line);
  return { when, title, alarm, link: `${FOCUS_ADDRESS}?ring=${fingerprint(`${when} ${title} ${alarm}`)}` };
}

/** Everything that has to ring after `now`, the soonest first. `asAlarm` is whether what was planned rings as an alarm. */
export function ringsAhead(input: PingInput, asAlarm: boolean, now: string): Ring[] {
  const { timer, tasks } = input;
  const rings = comingUp(input).map((coming) => toRing(moment(coming), coming.line, coming.isPlanned && asAlarm));
  if (timer) {
    // A reminder knows no seconds, and before the end it would not be true.
    const end = new Date(Math.ceil(Date.parse(timer.endsAt) / MS_PER_MINUTE) * MS_PER_MINUTE);
    rings.push(toRing(clockAt(end), wordsAtEnd(timer, tasks).line, asAlarm));
  }
  // What was written down twice rings once.
  const each = [...new Map(rings.map((ring) => [ring.link, ring])).values()];
  return stillToCome(each, now)
    .sort((a, b) => a.when.localeCompare(b.when))
    .slice(0, MOST_PINGS);
}

export function stillToCome(rings: readonly Ring[], now: string): Ring[] {
  return rings.filter(({ when }) => when > now);
}

export function sameRings(one: readonly Ring[], other: readonly Ring[]): boolean {
  return one.length === other.length && one.every(({ link }, place) => link === other[place]?.link);
}

/** The text of the list. */
export function listOf(rings: readonly Ring[]): string {
  return `${JSON.stringify({ about: ABOUT, rings }, null, 2)}\n`;
}

/** The rings in the text of a list; null when it is none, or was cut off. */
function ringsIn(text: string | null): Ring[] | null {
  try {
    return (JSON.parse(text ?? '') as { rings?: Ring[] }).rings ?? null;
  } catch {
    return null;
  }
}

/** What a list has to say once these are the rings still to come; null when it says so already. That others are over by now is no change. */
export function newList(list: string | null, rings: readonly Ring[], now: string): string | null {
  const said = ringsIn(list);
  return said && sameRings(stillToCome(said, now), rings) ? null : listOf(rings);
}

function aheadIn(text: string | null, now: string): Ring[] {
  return stillToCome(ringsIn(text) ?? [], now);
}

/** Whether something on the list is not set, although it is still to come. */
export function isSomeUnset({ list, receipt }: RingFiles, now: string): boolean {
  const set = new Set(aheadIn(receipt, now).map(({ link }) => link));
  return aheadIn(list, now).some(({ link }) => !set.has(link));
}

/** How things stand, as the settings say it. */
export function standing({ list, receipt }: RingFiles, now: string): string {
  if (list === null) return `Nothing is set yet. Open Focus once, and then run the shortcut “${RINGS_SHORTCUT}”.`;
  if (receipt === null) return `Nothing is set yet. Run the shortcut “${RINGS_SHORTCUT}” once.`;
  const rings = aheadIn(list, now);
  if (!sameRings(rings, aheadIn(receipt, now))) return 'The last changes are not set yet. Your iPhone sets them once you have left Obsidian there.';
  const last = rings.at(-1);
  if (!last) return 'Nothing is planned that could ring.';
  const day = dayOf(last.when);
  return `Set to ring until ${weekdayName(day)} ${shortDate(day)}.`;
}
