/**
 * The calendars a person has connected: fetched from their addresses, held for a while, and read
 * when asked.
 *
 * The address of a calendar is a key to it, and what is in it is private, also to the people in it.
 * So everything here stays in memory and is gone when the app closes. Neither the text of a calendar
 * nor its address is ever written down, logged or put in an error, and when a fetch fails its reason
 * is dropped, because the reason can hold the address.
 */

import type { Day, Outside } from '../core/types.ts';
import { isCalendar, outsideFromIcs, together } from './ics.ts';

/** Gets the text behind an address. Obsidian supplies one that is not subject to CORS; tests supply a fake. */
export type FetchText = (address: string) => Promise<string>;

/** Calls `done` once the time is up, and gives a way to call that off. Tests supply one that does not wait. */
export type StartTimer = (done: () => void, milliseconds: number) => () => void;

/** How long the text of a calendar is good for before it is fetched again. */
export const FRESH_FOR_MINUTES = 15;

/** How long an address that could not be read is left alone before it is tried again. */
export const TRY_AGAIN_AFTER_MINUTES = 1;

/** How long an address may take to answer. */
export const GIVE_UP_AFTER_SECONDS = 20;

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** The names a computer has for itself, as `URL` writes them. */
const THIS_MACHINE: readonly string[] = ['localhost', '127.0.0.1', '[::1]'];

/** What is known of one address. */
interface Held {
  /** The last text from it that was a calendar; null until there has been one. */
  text: string | null;
  /** What the text was last found to hold, and on which days: reading a large calendar takes seconds. */
  reading: { from: Day; to: Day; outside: Outside | null } | null;
  /** The moment, in milliseconds, before which it is not fetched again. */
  restsUntil: number;
  /** The fetch under way, which everyone who asks meanwhile waits for; null when there is none. */
  fetching: Promise<void> | null;
}

/**
 * The addresses in a settings field, one per line: trimmed, `webcal://` turned into `https://`,
 * repeats dropped. Anything that is not an https address (or http on this machine itself) is left
 * out, because the address is a key to the person's calendar and must not travel in the clear.
 */
export function calendarAddresses(text: string): string[] {
  const addresses = text.split('\n').map((line) => line.trim().replace(/^webcal:\/\//i, 'https://'));
  return [...new Set(addresses.filter(isSafeAddress))];
}

function isSafeAddress(address: string): boolean {
  try {
    const { protocol, hostname } = new URL(address);
    return protocol === 'https:' || (protocol === 'http:' && THIS_MACHINE.includes(hostname));
  } catch {
    return false;
  }
}

const startRealTimer: StartTimer = (done, milliseconds) => {
  const timer = setTimeout(done, milliseconds);
  return () => clearTimeout(timer);
};

/** What a text holds on these days; null when there is no making sense of it. */
function outsideIn(text: string, from: Day, to: Day): Outside | null {
  try {
    return outsideFromIcs(text, from, to);
  } catch {
    return null;
  }
}

function readingOf(held: Held, from: Day, to: Day): Outside | null {
  if (held.text === null) return null;
  if (held.reading?.from !== from || held.reading.to !== to) held.reading = { from, to, outside: outsideIn(held.text, from, to) };
  return held.reading.outside;
}

export class CalendarFeeds {
  private readonly fetchText: FetchText;
  private readonly now: () => Date;
  private readonly startTimer: StartTimer;
  private readonly held = new Map<string, Held>();

  constructor(fetchText: FetchText, now: () => Date, startTimer: StartTimer = startRealTimer) {
    this.fetchText = fetchText;
    this.now = now;
    this.startTimer = startTimer;
  }

  /**
   * What all these calendars hold on these days together, and how many of them could not be read at
   * all. Never throws.
   */
  async read(addresses: readonly string[], from: Day, to: Day): Promise<{ outside: Outside; unread: number }> {
    const feeds = await Promise.all([...new Set(addresses)].map((address) => this.freshFor(address)));
    const calendars = feeds.flatMap((held) => readingOf(held, from, to) ?? []);
    return { outside: together(calendars), unread: feeds.length - calendars.length };
  }

  /** What is held of a calendar, fetched first when that is no longer fresh. */
  private async freshFor(address: string): Promise<Held> {
    const held = this.heldFor(address);
    if (held.fetching === null && this.now().getTime() >= held.restsUntil) {
      held.fetching = this.refresh(address, held);
    }
    await held.fetching;
    return held;
  }

  private heldFor(address: string): Held {
    const known = this.held.get(address);
    if (known !== undefined) return known;
    const held: Held = { text: null, reading: null, restsUntil: 0, fetching: null };
    this.held.set(address, held);
    return held;
  }

  private async refresh(address: string, held: Held): Promise<void> {
    const text = await this.fetchInTime(address);
    if (text !== null && text !== held.text) Object.assign(held, { text, reading: null });
    const minutes = text === null ? TRY_AGAIN_AFTER_MINUTES : FRESH_FOR_MINUTES;
    held.restsUntil = this.now().getTime() + minutes * MS_PER_MINUTE;
    held.fetching = null;
  }

  /** The calendar at an address, or null when none came in time. */
  private fetchInTime(address: string): Promise<string | null> {
    return new Promise((resolve) => {
      const stopTimer = this.startTimer(() => resolve(null), GIVE_UP_AFTER_SECONDS * MS_PER_SECOND);
      void this.fetchCalendar(address).then((text) => {
        stopTimer();
        resolve(text);
      });
    });
  }

  /** The calendar at an address, or null when the fetch fails or brings something else. */
  private async fetchCalendar(address: string): Promise<string | null> {
    try {
      const text = await this.fetchText(address);
      return isCalendar(text) ? text : null;
    } catch {
      return null;
    }
  }
}
