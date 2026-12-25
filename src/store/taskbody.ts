/**
 * The body of a task note: its mini tasks as ordinary Markdown checkboxes, so they can be ticked in
 * Obsidian too; the remarks written under them; and everything else as the free text of "where do I
 * pick this up?".
 *
 * A remark is a line indented under a checkbox. It belongs to that mini task: it stays with it when
 * the mini task is ticked, renamed or moved and when the free text is replaced, and it goes only
 * when the mini task is taken off the list.
 *
 * The body is the person's own page. Writing it touches only the lines it must, and what is written
 * reads back as exactly the mini tasks and the free text it was given. The one exception is free
 * text with a checkbox typed into it: in the note that is a mini task, whoever wrote it.
 */

import { lineParts } from '../core/capture.ts';
import { cleanWords } from '../core/minitasks.ts';
import type { MiniTask, Task } from '../core/types.ts';

const LINE_BREAK = /\r?\n/;

const BRACKETS = /\[.\]/u;
const OPEN_BRACKETS = '[ ]';
const TICKED_BRACKETS = '[x]';

/** What stands in front of a mini task when the note has no checkbox for it to look like. */
const PLAIN_MARKER = `- ${OPEN_BRACKETS} `;

/** The number of a numbered line, after its indentation. Markdown allows it nine digits. */
const LINE_NUMBER = /^(\s*)(\d{1,9})/;

/** A tab, as wide as Obsidian draws it. */
const TAB_IN_SPACES = '    ';

// --- Reading ------------------------------------------------------------------

/** A line written under a checkbox, or a blank one in front of such a line. */
interface Remark {
  /** Its place among the lines. */
  at: number;
  line: string;
}

/** A checkbox in the note: a mini task, and how and where it is written there. */
interface Box extends MiniTask {
  /** Its place among the lines. */
  at: number;
  /** Its indentation, bullet and brackets, up to the words. */
  marker: string;
  /** The words as they were typed, which may be spaced unlike `text`. */
  typed: string;
  remarks: readonly Remark[];
  /** The place of the first of its twins, its neighbours in the list that are alike. Its own when it has none. */
  firstTwin: number;
}

function isBlank(line: string): boolean {
  return line.trim() === '';
}

function indentation(line: string): number {
  return line.replaceAll('\t', TAB_IN_SPACES).search(/\S/);
}

function isAlike(mini: MiniTask, other: MiniTask | undefined): boolean {
  return mini.text === other?.text && mini.done === other.done;
}

/** A checkbox whose remarks are still being gathered. */
type OpenBox = Box & { remarks: Remark[] };

/** The checkbox on this line, given the one before it. Null for any other line, as a checkbox without words is. */
function boxOn(line: string, at: number, before: Box | undefined): OpenBox | null {
  const { marker, ticked, words } = lineParts(line);
  if (ticked === null || words === '') return null;
  const mini = { text: cleanWords(words), done: ticked };
  const firstTwin = before !== undefined && isAlike(mini, before) ? before.firstTwin : at;
  return { ...mini, at, marker, typed: line.slice(marker.length), remarks: [], firstTwin };
}

/**
 * The checkboxes on these lines, each with its remarks. A line is a remark on the nearest checkbox
 * above it that it is indented further than, as long as every line between the two is as well. So
 * what follows a nested checkbox can still be a remark on the one around it.
 */
function boxesIn(lines: readonly string[]): Box[] {
  const boxes: OpenBox[] = [];
  /** Those the next line can still be under, the nearest last. */
  let around: OpenBox[] = [];
  let blanks: Remark[] = [];
  for (const [at, line] of lines.entries()) {
    if (isBlank(line)) {
      blanks.push({ at, line });
      continue;
    }
    around = around.filter((box) => indentation(box.marker) < indentation(line));
    const box = boxOn(line, at, boxes.at(-1));
    if (box === null) {
      around.at(-1)?.remarks.push(...blanks, { at, line });
    } else {
      boxes.push(box);
      around.push(box);
    }
    blanks = [];
  }
  return boxes;
}

/** The places of these checkboxes and of all their remarks. */
function linesTakenBy(boxes: readonly Box[]): Set<number> {
  return new Set(boxes.flatMap((box) => [box.at, ...box.remarks.map((remark) => remark.at)]));
}

/** The lines without the ones taken out (null), and with the blank lines left behind there closed up to one. */
function closedUp(lines: ReadonlyArray<string | null>): string[] {
  const kept: string[] = [];
  let blanks: string[] = [];
  let tookOut = false;
  const gap = () => (tookOut ? blanks.slice(0, 1) : blanks);
  for (const line of lines) {
    if (line === null) {
      tookOut = true;
    } else if (isBlank(line)) {
      blanks.push(line);
    } else {
      kept.push(...gap(), line);
      blanks = [];
      tookOut = false;
    }
  }
  return [...kept, ...gap()];
}

/** What the lines say besides these checkboxes and their remarks. */
function freeLines(lines: readonly string[], boxes: readonly Box[]): string[] {
  const taken = linesTakenBy(boxes);
  return closedUp(lines.map((line, at) => (taken.has(at) ? null : line)));
}

function freeText(lines: readonly string[], boxes: readonly Box[]): string {
  return freeLines(lines, boxes).join('\n').trim();
}

/**
 * What a note's body holds for the task: the mini tasks, and the free text of "where do I pick this
 * up?". The remarks under the mini tasks are in neither, because they are in the note and not on the
 * card: there for whoever opens it, and out of the way of the one step to take now.
 */
export function readBody(body: string): { pickUp: string; miniTasks: MiniTask[] } {
  const lines = body.split(LINE_BREAK);
  const boxes = boxesIn(lines);
  return { pickUp: freeText(lines, boxes), miniTasks: boxes.map(({ text, done }) => ({ text, done })) };
}

// --- Which mini task has which checkbox ---------------------------------------

/** How many mini tasks, counted from the first, are alike in both lists. */
function alikeFromTheTop(some: readonly MiniTask[], others: readonly MiniTask[]): number {
  const different = some.findIndex((mini, place) => !isAlike(mini, others[place]));
  return different === -1 ? some.length : different;
}

/** Takes the first one that fits out of the list; null when none does. */
function take<T>(list: T[], fits: (item: T) => boolean): T | null {
  const place = list.findIndex(fits);
  return place === -1 ? null : (list.splice(place, 1)[0] ?? null);
}

/**
 * For each wanted mini task the box it has in the note, or null when it is new to it. Same words are
 * the same mini task. What is alike from the top and from the bottom of the list is settled first,
 * so that after a single change every mini task has its own box, even when some say the same.
 */
function boxesFor(wanted: readonly MiniTask[], boxes: readonly Box[]): Array<Box | null> {
  const top = alikeFromTheTop(wanted, boxes);
  const bottom = alikeFromTheTop(wanted.slice(top).reverse(), boxes.slice(top).reverse());
  const between = wanted.slice(top, wanted.length - bottom);
  const free = boxes.slice(top, boxes.length - bottom);
  const alike = between.map((mini) => take(free, (box) => isAlike(mini, box)));
  const sameWords = between.map((mini, place) => alike[place] ?? take(free, (box) => box.text === mini.text));
  const own = withRenames([...boxes.slice(0, top), ...sameWords, ...boxes.slice(boxes.length - bottom)], free);
  return withTwinsRemarks(own, boxes.filter((box) => !own.includes(box)));
}

/**
 * The same, with the renames: a box whose words are gone is that of the new mini task which stands
 * in its place, between the same two others.
 */
function withRenames(own: ReadonlyArray<Box | null>, gone: readonly Box[]): Array<Box | null> {
  const free = [...gone];
  const places = placesOf(own);
  let passed = 0;
  return own.map((box) => {
    if (box !== null) {
      passed += 1;
      return box;
    }
    const above = places[passed - 1] ?? -1;
    const below = places[passed] ?? Infinity;
    return take(free, ({ at }) => at > above && at < below);
  });
}

/**
 * The same, where one box stands for its twins that are gone as well. When one of two twins is taken
 * off, the list does not say which. So the one that stays has the remarks of both, because one too
 * many is better than the wrong one lost, and it is the one furthest out, under which all of them fit.
 */
function withTwinsRemarks(own: ReadonlyArray<Box | null>, gone: readonly Box[]): Array<Box | null> {
  const lastTwins = new Map(own.flatMap((box): Array<[number, Box]> => (box === null ? [] : [[box.firstTwin, box]])));
  return own.map((box) => {
    if (box === null || lastTwins.get(box.firstTwin) !== box) return box;
    const twins = [box, ...gone.filter(({ firstTwin }) => firstTwin === box.firstTwin)];
    const [furthestOut = box] = twins.sort((a, b) => indentation(a.marker) - indentation(b.marker));
    return { ...furthestOut, remarks: twins.flatMap(({ remarks }) => remarks) };
  });
}

/** The places of the checkboxes among these, from the top of the note down. */
function placesOf(own: ReadonlyArray<Box | null>): number[] {
  return own.flatMap((box) => box?.at ?? []).sort((a, b) => a - b);
}

// --- Writing ------------------------------------------------------------------

/** A wanted mini task, the box it has in the note, if any, and the line it will have there. */
interface Entry {
  mini: MiniTask;
  box: Box | null;
  line: string;
}

function withBrackets(marker: string, done: boolean): string {
  return marker.replace(BRACKETS, done ? TICKED_BRACKETS : OPEN_BRACKETS);
}

/** The marker for the line after one with this marker: the same, or the next number in a numbered list. */
function markerAfter(marker: string): string {
  return marker.replace(LINE_NUMBER, (_, space: string, number: string) => `${space}${Number(number) + 1}`);
}

/** The line of a box, with only what the mini task says differently changed. */
function rewritten(box: Box, mini: MiniTask): string {
  const marker = mini.done === box.done ? box.marker : withBrackets(box.marker, mini.done);
  return marker + (mini.text === box.text ? box.typed : mini.text);
}

/**
 * The wanted mini tasks as they will stand in the note. A new one looks like the one before it, or
 * at the top of the list like the first that has a box.
 */
function entriesFor(wanted: readonly MiniTask[], boxes: readonly Box[]): Entry[] {
  const own = boxesFor(wanted, boxes);
  let marker = own.find((box) => box !== null)?.marker ?? PLAIN_MARKER;
  return wanted.map((mini, place) => {
    const box = own[place] ?? null;
    if (box !== null) {
      marker = box.marker;
      return { mini, box, line: rewritten(box, mini) };
    }
    if (place > 0) marker = markerAfter(marker);
    return { mini, box, line: withBrackets(marker, mini.done) + mini.text };
  });
}

/** Which of its remarks a mini task takes along when its line is written. */
type TakenAlong = (box: Box) => readonly Remark[];

/** Only those right below it, before any nested checkbox. The others stay where they are. */
const rightBelow: TakenAlong = (box) => box.remarks.filter((remark, place) => remark.at === box.at + 1 + place);

const allRemarks: TakenAlong = (box) => box.remarks;

/** The lines of an entry with these of its remarks. */
function linesOf({ box, line }: Entry, takenAlong: TakenAlong): string[] {
  return [line, ...(box === null ? [] : takenAlong(box)).map((remark) => remark.line)];
}

/**
 * The lines with these entries on them, and without the boxes that no entry has.
 * The places of the boxes that stay are filled from the top in the order of the entries, so putting
 * the list in another order moves nothing else. A new entry goes right after the one before it, or
 * above the first.
 */
function inPlace(
  lines: readonly string[],
  boxes: readonly Box[],
  entries: readonly Entry[],
  takenAlong: TakenAlong,
): string[] {
  const own = entries.flatMap(({ box }) => box ?? []);
  const places = placesOf(own);
  const written = places.map((): string[] => []);
  let reached = 0;
  for (const entry of entries) {
    if (entry.box !== null) reached += 1;
    written[Math.max(0, reached - 1)]?.push(...linesOf(entry, takenAlong));
  }

  const moved = new Set(own.flatMap(takenAlong).map((remark) => remark.at));
  const staying = linesTakenBy(own);
  const before = linesTakenBy(boxes);
  return closedUp(
    lines.flatMap((line, at) => {
      if (moved.has(at)) return [];
      return written[places.indexOf(at)] ?? [before.has(at) && !staying.has(at) ? null : line];
    }),
  );
}

/** The lines split into the blank ones they open with, what they hold, and the blank ones they end with. */
function framed(lines: readonly string[]): { opening: string[]; held: string[]; ending: string[] } {
  const first = lines.findIndex((line) => !isBlank(line));
  // In an empty body, what is written goes on the last line.
  if (first === -1) return { opening: lines.slice(0, -1), held: [], ending: [] };
  const afterLast = lines.length - [...lines].reverse().findIndex((line) => !isBlank(line));
  return { opening: lines.slice(0, first), held: lines.slice(first, afterLast), ending: lines.slice(afterLast) };
}

/** This text and after a blank line the entries, inside the blank lines the body opens and ends with. */
function textThenList(lines: readonly string[], text: readonly string[], entries: readonly Entry[]): string[] {
  const { opening, ending } = framed(lines);
  const { held } = framed(text);
  const list = entries.flatMap((entry) => linesOf(entry, allRemarks));
  const between = held.length > 0 && list.length > 0 ? [''] : [];
  return [...opening, ...held, ...between, ...list, ...ending];
}

function remarksOn(box: Box | null | undefined): string {
  return (box?.remarks ?? []).map((remark) => remark.line).join('\n');
}

/** Whether the lines hold this free text and these mini tasks, each with its own remarks and no others. */
function readsRight(lines: readonly string[], pickUp: string, entries: readonly Entry[]): boolean {
  const boxes = boxesIn(lines);
  if (freeText(lines, boxes) !== pickUp) return false;
  return entries.every(({ mini, box }, place) => isAlike(mini, boxes[place]) && remarksOn(box) === remarksOn(boxes[place]));
}

/**
 * The body for this task, changed as little as possible from what is there now.
 *
 * A line can come to mean something else without being touched: under another checkbox, it is a
 * remark on that one. So what would be written is read back first. The list is brought up to date
 * where it stands, with the remarks left alone or else gathered under their mini tasks, whichever
 * reads right first. The text and then the list always does, and is also the way for new text.
 */
export function writeBody(existing: string, task: Pick<Task, 'pickUp' | 'miniTasks'>): string {
  const lines = existing.split(LINE_BREAK);
  const boxes = boxesIn(lines);
  const pickUp = task.pickUp.trim();
  const isSameText = pickUp === freeText(lines, boxes);
  const isSameList = boxes.length === task.miniTasks.length && alikeFromTheTop(boxes, task.miniTasks) === boxes.length;
  if (isSameText && isSameList) return existing;

  const entries = entriesFor(task.miniTasks, boxes);
  const ways = [rightBelow, allRemarks].map((takenAlong) => inPlace(lines, boxes, entries, takenAlong));
  const text = isSameText ? freeLines(lines, boxes) : pickUp.split(LINE_BREAK);
  const written = ways.find((way) => readsRight(way, pickUp, entries)) ?? textThenList(lines, text, entries);
  // The first line break in the note stands for all of them, so a note from Windows stays one.
  return written.join(LINE_BREAK.exec(existing)?.[0] ?? '\n');
}
