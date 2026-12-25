/**
 * The body of a task note: its mini tasks as ordinary Markdown checkboxes, so they can be ticked in
 * Obsidian too, each with the remarks written under it; and everything else as the free text of
 * "where do I pick this up?".
 *
 * The body is the person's own page, so writing touches only the lines it must. What is written reads
 * back as given, but for a checkbox typed into the free text: in the note that is a mini task.
 */

import type { MiniTask, Task } from '../core/types.ts';
import { boxesIn, closedUp, freeLines, freeText, indentation, isBlank, joined, linesOf, placesTakenBy } from './bodylines.ts';
import type { Box, Line } from './bodylines.ts';
import { lineBreakOf } from './frontmatter.ts';

type Body = Pick<Task, 'pickUp' | 'miniTasks'>;

const BRACKETS = /\[.\]/u;
/** What stands in front of a mini task when the note has none it can look like. */
const PLAIN_MARKER = '- [ ] ';
/** The number of a numbered line, after its indentation. Markdown allows it nine digits. */
const LINE_NUMBER = /^(\s*)(\d{1,9})/;

export function readBody(body: string): Body {
  const lines = linesOf(body);
  const boxes = boxesIn(lines);
  const miniTasks = boxes.map(({ text, done, remarks }) => (remarks.length === 0 ? { text, done } : { text, done, remarks }));
  return { pickUp: freeText(lines, boxes), miniTasks };
}

// --- Which mini task is which in the note -------------------------------------

function haveSameRemarks(mini: MiniTask, other: MiniTask): boolean {
  return (mini.remarks ?? []).join('\n') === (other.remarks ?? []).join('\n');
}

function isSame(mini: MiniTask, other: MiniTask | undefined): boolean {
  return other !== undefined && mini.text === other.text && mini.done === other.done && haveSameRemarks(mini, other);
}

function sameFromTheTop(some: readonly MiniTask[], others: readonly MiniTask[]): number {
  const different = some.findIndex((mini, place) => !isSame(mini, others[place]));
  return different === -1 ? some.length : different;
}

/** Takes the first one that fits out of the list. */
function take<T>(list: T[], fits: (item: T) => boolean): T | null {
  const place = list.findIndex(fits);
  return place === -1 ? null : (list.splice(place, 1)[0] ?? null);
}

function placesOf(own: ReadonlyArray<Box | null>): number[] {
  return own.flatMap((box) => box?.at ?? []).sort((a, b) => a - b);
}

/**
 * For each wanted mini task the one it is in the note, or null when it is new there. What is the same
 * from the top and from the bottom of the list is settled first, so that after a single change each
 * is itself again, even when some say the same.
 */
function boxesFor(wanted: readonly MiniTask[], boxes: readonly Box[]): Array<Box | null> {
  const top = sameFromTheTop(wanted, boxes);
  const bottom = sameFromTheTop(wanted.slice(top).reverse(), boxes.slice(top).reverse());
  const between = wanted.slice(top, wanted.length - bottom);
  const free = boxes.slice(top, boxes.length - bottom);
  const same = between.map((mini) => take(free, (box) => isSame(mini, box)));
  const sameWords = between.map((mini, place) => same[place] ?? take(free, (box) => box.text === mini.text));
  return withRenames([...boxes.slice(0, top), ...sameWords, ...boxes.slice(boxes.length - bottom)], free);
}

/** The same with the renames: one whose words are gone is the new one that stands between the same two others. */
function withRenames(own: ReadonlyArray<Box | null>, gone: Box[]): Array<Box | null> {
  const places = placesOf(own);
  let passed = 0;
  return own.map((box) => {
    if (box !== null) {
      passed += 1;
      return box;
    }
    const above = places[passed - 1] ?? -1;
    const below = places[passed] ?? Infinity;
    return take(gone, ({ at }) => at > above && at < below);
  });
}

// --- Writing ------------------------------------------------------------------

/** A wanted mini task, and what will be written for it. */
interface Entry {
  /** The one it is in the note, if any. */
  box: Box | null;
  line: Line;
  remarks: Line[];
  /** Where its remarks stand now; empty when they are new to the note. */
  under: readonly number[];
}

function withBrackets(marker: string, done: boolean): string {
  return marker.replace(BRACKETS, done ? '[x]' : '[ ]');
}

/** The same marker, or the next number in a numbered list. */
function markerAfter(marker: string): string {
  return marker.replace(LINE_NUMBER, (_, space: string, number: string) => `${space}${Number(number) + 1}`);
}

/** Remarks are only under a marker they are further in than, so it may have to be taken out to the margin. */
function markerOver(remarks: readonly string[], marker: string): string {
  const areUnder = remarks.every((remark) => isBlank(remark) || indentation(remark) > indentation(marker));
  return areUnder ? marker : marker.trimStart();
}

function lineFor(mini: MiniTask, marker: string, box: Box | null, lines: readonly Line[]): Line {
  const { text, end } = lines[box?.at ?? -1] ?? { text: '', end: '' };
  const mark = mini.done === box?.done ? marker : withBrackets(marker, mini.done);
  return { text: mark + (mini.text === box?.text ? text.slice(box.marker.length) : mini.text), end };
}

/** A new mini task looks like the one before it, or at the top like the first that was there. */
function entriesFor(wanted: readonly MiniTask[], lines: readonly Line[], boxes: readonly Box[]): Entry[] {
  const own = boxesFor(wanted, boxes);
  let marker = own.find((box) => box !== null)?.marker ?? PLAIN_MARKER;
  return wanted.map((mini, place) => {
    const box = own[place] ?? null;
    const under = box !== null && haveSameRemarks(mini, box) ? box.under : [];
    const remarks = (mini.remarks ?? []).map((text, index) => ({ text, end: lines[under[index] ?? -1]?.end ?? '' }));
    if (place > 0) marker = markerAfter(marker);
    marker = markerOver(mini.remarks ?? [], box?.marker ?? marker);
    return { box, line: lineFor(mini, marker, box, lines), remarks, under };
  });
}

/** The places of the remarks that do not follow right after their mini task, but after others nested in it. */
function placesFurtherDown(entries: readonly Entry[]): Set<number> {
  return new Set(entries.flatMap(({ box, under }) => under.filter((at, index) => box !== null && at !== box.at + 1 + index)));
}

/**
 * The places of the mini tasks that stay are filled from the top, so another order moves nothing
 * else; a new one goes right after the one before it. Remarks go along, but for those `staying`.
 */
function inPlace(lines: readonly Line[], boxes: readonly Box[], entries: readonly Entry[], staying: ReadonlySet<number>): Line[] {
  const places = placesOf(entries.map(({ box }) => box));
  const written = new Map(places.map((at): [number, Line[]] => [at, []]));
  let reached = 0;
  for (const { box, line, remarks, under } of entries) {
    if (box !== null) reached += 1;
    const alongWithIt = remarks.filter((_, index) => !staying.has(under[index] ?? -1));
    written.get(places[Math.max(0, reached - 1)] ?? -1)?.push(line, ...alongWithIt);
  }

  const taken = placesTakenBy(boxes);
  const moved = new Set(entries.flatMap(({ under }) => under));
  return closedUp(
    lines.flatMap((line, at) => {
      if (!taken.has(at) || staying.has(at)) return [line];
      return written.get(at) ?? (moved.has(at) ? [] : [null]);
    }),
  );
}

function withoutOuterBlanks(lines: readonly Line[]): Line[] {
  const written = lines.flatMap(({ text }, at) => (isBlank(text) ? [] : at));
  return lines.slice(written[0] ?? lines.length, (written.at(-1) ?? -1) + 1);
}

/** Between the blank lines the body opens and ends with. */
function textThenList(lines: readonly Line[], text: readonly Line[], entries: readonly Entry[]): Line[] {
  const list = entries.flatMap(({ line, remarks }) => [line, ...remarks]);
  const between = text.length > 0 && list.length > 0 ? [{ text: '', end: '' }] : [];
  const [opening, ...others] = withoutOuterBlanks(lines);
  // In an empty body, what is written goes on the last line.
  const first = opening === undefined ? lines.length - 1 : lines.indexOf(opening);
  return [...lines.slice(0, first), ...text, ...between, ...list, ...lines.slice(first + 1 + others.length)];
}

/**
 * The body for this task, changed as little as possible. A line can come to mean something else
 * without being touched, because under another mini task it is a remark on that one. So every way of
 * writing is read back, and the first that reads right is taken.
 */
export function writeBody(existing: string, { pickUp, miniTasks }: Body): string {
  const lines = linesOf(existing);
  const boxes = boxesIn(lines);
  const text = pickUp.trim();
  const readsRight = (written: readonly Line[]) => {
    const now = boxesIn(written);
    return freeText(written, now) === text && now.length === miniTasks.length && sameFromTheTop(miniTasks, now) === now.length;
  };
  if (readsRight(lines)) return existing;

  const entries = entriesFor(miniTasks, lines, boxes);
  // Remarks that come after a nested mini task are left there if they can be, or else gathered.
  const ways = [placesFurtherDown(entries), new Set<number>()].map((staying) => inPlace(lines, boxes, entries, staying));
  const textLines = text === freeText(lines, boxes) ? freeLines(lines, boxes) : linesOf(text);
  const written = ways.find(readsRight) ?? textThenList(lines, withoutOuterBlanks(textLines), entries);
  return joined(written, lineBreakOf(existing));
}
