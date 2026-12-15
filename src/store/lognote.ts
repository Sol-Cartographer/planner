import { parseDay } from '../core/dates.ts';
import type { Day } from '../core/types.ts';

/**
 * The log as Focus keeps it in the vault: one note per month, a heading per day.
 *
 *   ## 2026-12-14
 *
 *   - 10:42 started “Reply to the landlord”
 *   - 10:47 finished “Reply to the landlord”
 *
 *   ## 2026-12-15
 *
 *   - 09:01 opened
 *
 * A month is a dozen notes a year instead of hundreds, and still short enough to read. Before
 * this the log was one note per day, named for the day; those are carried over only when asked.
 * These functions are pure; `VaultStore` does the file work. They only ever add lines: whatever
 * the person wrote in a log note stays exactly as they wrote it.
 */

const MONTH_LENGTH = 'YYYY-MM'.length;
const DAY_HEADING = /^## (\d{4}-\d{2}-\d{2})\s*$/;
/** Any Markdown heading that has words: up to three spaces, one to six `#`, a space, the words. */
const MARKDOWN_HEADING = /^\s{0,3}#{1,6}\s+(\S.*)$/;
const FRONTMATTER_FENCE = '---';
const LINE_BREAK = /\r?\n/;

/** The name of the month note that holds this day's log, without `.md`: `2026-12`. */
export function logNoteName(day: Day): string {
  return day.slice(0, MONTH_LENGTH);
}

/**
 * The day an old daily log note is for, from its name, or null when the name is anything else.
 * Only the exact form Focus wrote counts (`2026-12-05`, not `2026-12-5`), so the day always leads
 * back to the same note and a note the person named themselves is never taken for a log.
 */
export function dailyLogDay(name: string): Day | null {
  return parseDay(name) === name ? name : null;
}

/** The days that have an old daily log note among these note names, oldest first. */
export function dailyLogDays(names: readonly string[]): Day[] {
  return names.flatMap((name) => dailyLogDay(name) ?? []).sort();
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function headingDay(line: string): Day | null {
  return DAY_HEADING.exec(line)?.[1] ?? null;
}

function withoutTrailingBlanks(lines: readonly string[]): string[] {
  let length = lines.length;
  while (length > 0 && isBlank(lines[length - 1] ?? '')) length -= 1;
  return lines.slice(0, length);
}

/** Where the section that starts at `heading` stops: the next day's heading, or the end of the note. */
function sectionEnd(lines: readonly string[], heading: number): number {
  const next = lines.findIndex((line, index) => index > heading && headingDay(line) !== null);
  return next === -1 ? lines.length : next;
}

/** The lines under the day's heading, or none when the day has no section yet. */
function sectionLines(lines: readonly string[], day: Day): string[] {
  const heading = lines.findIndex((line) => headingDay(line) === day);
  return heading === -1 ? [] : lines.slice(heading + 1, sectionEnd(lines, heading));
}

/** Where in a day's section, given the line of its heading, new lines are put. */
type Placing = (lines: readonly string[], heading: number, added: readonly string[]) => string[];

/** The lines added after the last thing written in the section, keeping the blank line before the next day. */
const lastInSection: Placing = (lines, heading, added) => {
  const end = sectionEnd(lines, heading);
  const lastWritten = heading + withoutTrailingBlanks(lines.slice(heading, end)).length - 1;
  const afterHeading = lastWritten === heading ? [''] : [];
  const beforeNextDay = lastWritten + 1 === end && end < lines.length ? [''] : [];
  return [...lines.slice(0, lastWritten + 1), ...afterHeading, ...added, ...beforeNextDay, ...lines.slice(lastWritten + 1)];
};

/** The lines added straight after the heading and its blank line, above whatever the section already holds. */
const firstInSection: Placing = (lines, heading, added) => {
  const end = sectionEnd(lines, heading);
  const hasBlankAfterHeading = heading + 1 < end && isBlank(lines[heading + 1] ?? '');
  const place = hasBlankAfterHeading ? heading + 2 : heading + 1;
  const afterHeading = hasBlankAfterHeading ? [] : [''];
  const beforeNextDay = place === end && end < lines.length ? [''] : [];
  return [...lines.slice(0, place), ...afterHeading, ...added, ...beforeNextDay, ...lines.slice(place)];
};

/** A new section for the day at its place in date order: before the first later day, else at the end. */
function withNewSection(lines: readonly string[], day: Day, added: readonly string[]): string[] {
  const later = lines.findIndex((line) => (headingDay(line) ?? '') > day);
  const before = later === -1 ? withoutTrailingBlanks(lines) : lines.slice(0, later);
  const after = later === -1 ? [] : ['', ...lines.slice(later)];
  const lastBefore = before[before.length - 1];
  const gap = lastBefore === undefined || isBlank(lastBefore) ? [] : [''];
  return [...before, ...gap, `## ${day}`, '', ...added, ...after];
}

/**
 * The note with these lines added under the day, placed as asked when the day already has a
 * section. Adding nothing leaves the note untouched, byte for byte.
 */
function withLinesUnderDay(text: string, day: Day, added: readonly string[], place: Placing): string {
  if (added.length === 0) return text;
  const lines = text.split('\n');
  const heading = lines.findIndex((line) => headingDay(line) === day);
  const changed = heading === -1 ? withNewSection(lines, day, added) : place(lines, heading, added);
  return `${withoutTrailingBlanks(changed).join('\n')}\n`;
}

/** The wanted lines that are not already there, counting copies: wanted twice and there once leaves one. */
function missingFrom(present: readonly string[], wanted: readonly string[]): string[] {
  const unmatched = new Map<string, number>();
  for (const line of present) unmatched.set(line, (unmatched.get(line) ?? 0) + 1);
  return wanted.filter((line) => {
    const copies = unmatched.get(line) ?? 0;
    if (copies === 0) return true;
    unmatched.set(line, copies - 1);
    return false;
  });
}

/**
 * The month note with one more line of log under the day. It always adds: the same minute can
 * log the same words twice, and both happened.
 */
export function withLogLine(text: string, day: Day, line: string): string {
  return withLinesUnderDay(text, day, [`- ${line}`], lastInSection);
}

/** The lines without the two fences of frontmatter at the very top, when there is a whole block of it. */
function withoutFrontmatterFences(lines: readonly string[]): readonly string[] {
  if (lines[0]?.trimEnd() !== FRONTMATTER_FENCE) return lines;
  const closing = lines.findIndex((line, index) => index > 0 && line.trimEnd() === FRONTMATTER_FENCE);
  return closing === -1 ? lines : [...lines.slice(1, closing), ...lines.slice(closing + 1)];
}

/** A heading as a bullet of its words, so that no carried line can ever be read as a day's heading. */
function carriedLine(line: string): string {
  const words = MARKDOWN_HEADING.exec(line)?.[1];
  return words === undefined ? line : `- ${words.trim()}`;
}

/**
 * The lines of an old daily log note worth carrying into the month note: every line with
 * something on it, as written. Nothing the person added is dropped, since the daily note goes to
 * the trash afterwards; only the fences around frontmatter go, and headings become bullets.
 */
export function carriedLines(dailyText: string): string[] {
  return withoutFrontmatterFences(dailyText.split(LINE_BREAK))
    .filter((line) => !isBlank(line))
    .map(carriedLine);
}

/**
 * The month note with these whole lines under the day, each added only as many times as it is
 * not already there. Carrying the same daily note in twice (a second device, a run that was cut
 * short) therefore changes nothing the second time.
 *
 * They go first in their day, in their own order. On the day of the update the old daily note
 * holds the morning and the month note already holds the afternoon, so this reads in time order.
 */
export function withDayLines(text: string, day: Day, lines: readonly string[]): string {
  return withLinesUnderDay(text, day, missingFrom(sectionLines(text.split('\n'), day), lines), firstInSection);
}
