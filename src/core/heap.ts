/**
 * A heap: everything on somebody's mind in one text, typed or spoken, and the tasks that are made of it.
 *
 * Every task names the words it was made of. A task whose words the person never said is dropped, and all
 * words that no taken task was made of are left over, so that nothing they said is lost on the way.
 */

import { leaveWordsOut, lineParts } from './capture.ts';
import type { TaskDraft } from './types.ts';

export const MOST_TASKS = 40;

/** A task made of a heap, and the words of the heap it was made of: one piece for each place they stand in. */
export interface HeapTask extends TaskDraft {
  from: readonly string[];
}

interface Place {
  start: number;
  end: number;
}

/** Stands in the heap where words were taken out. Nobody can type it. */
const CUT = '\u0000';

/** Anywhere but in the middle of a word, so that "tax" is not found in "taxi". */
const NOT_IN_A_WORD = String.raw`(?:(?<![\p{L}\p{M}\p{N}])|(?![\p{L}\p{M}\p{N}]))`;

/** What is left of a sentence's punctuation when the words beside it are gone. */
const BEFORE_THE_WORDS = /^(?:[\s,;.:!?…)\]]|[-–—]\s)+/u;
const AFTER_THE_WORDS = /[\s,;:([\-–—]+$/u;

/** The tasks that were really made of this heap, each with the person's own words where its title leaves some out. */
export function tasksFoundIn(heap: string, tasks: readonly HeapTask[]): HeapTask[] {
  const found = tasks.flatMap((task) => {
    const from = task.from.filter((piece) => placesOf(piece, heap).length > 0);
    return from.length > 0 ? [withOwnWords({ ...task, from })] : [];
  });
  return found.slice(0, MOST_TASKS);
}

function withOwnWords(task: HeapTask): HeapTask {
  const words = task.from.join('\n');
  return leaveWordsOut([task.title], words) ? { ...task, body: words } : task;
}

/** Without an assistant every line is a task as written. */
export function tasksFromLines(heap: string): HeapTask[] {
  const lines = heap.split('\n').map((line) => lineParts(line).words);
  return lines
    .filter(saysSomething)
    .slice(0, MOST_TASKS)
    .map((words) => ({ title: words, from: [words] }));
}

/** The heap without the words of the tasks that were taken, a line for each piece that is left. */
export function leftOver(heap: string, taken: readonly Pick<HeapTask, 'from'>[]): string {
  let left = '';
  let at = 0;
  for (const { start, end } of placesTaken(heap, taken)) {
    if (end <= at) continue;
    left += heap.slice(at, Math.max(at, start)) + CUT;
    at = end;
  }
  left += heap.slice(at);
  return left.split('\n').flatMap(piecesLeft).join('\n');
}

/** What stood between two tasks and says nothing without them. */
const ONLY_JOINS = /^(?:(?:and|also|then|or|but|so|oh|ok|okay|und|auch|dann|oder|aber|ach)(?:[\s,.…!-]+|$))+$/iu;

function piecesLeft(line: string): string[] {
  const { marker, words } = lineParts(line);
  if (!line.includes(CUT)) return saysSomething(words) ? [line.trimEnd()] : [];
  const pieces = line.slice(marker.length).split(CUT);
  return pieces.flatMap((piece, index) => {
    const tidy = piece.replace(BEFORE_THE_WORDS, '').replace(AFTER_THE_WORDS, '');
    if (!saysSomething(tidy) || ONLY_JOINS.test(tidy)) return [];
    return [index === 0 ? marker + tidy : tidy];
  });
}

/** Whether there is a letter, a number or an emoji in it. */
function saysSomething(text: string): boolean {
  return /[\p{L}\p{N}\p{So}]/u.test(text);
}

/** Where the words of these tasks stand, in the order of the heap. The longest piece chooses first. */
function placesTaken(heap: string, taken: readonly Pick<HeapTask, 'from'>[]): Place[] {
  const pieces = taken.flatMap(({ from }) => from).sort((one, other) => other.length - one.length);
  const places: Place[] = [];
  for (const piece of pieces) {
    const place = bestPlace(placesOf(piece, heap), places, heap);
    if (place) places.push(place);
  }
  return places.sort((one, other) => one.start - other.start);
}

/**
 * The same words can stand in several places, and "milk" is also in "oat milk". So a place where they stand by
 * themselves comes first, then one that is taken already, because two tasks can share words.
 */
function bestPlace(found: readonly Place[], taken: readonly Place[], heap: string): Place | undefined {
  const isFree = (place: Place) => taken.every(({ start, end }) => place.end <= start || end <= place.start);
  const isShared = (place: Place) => taken.some(({ start, end }) => start <= place.start && place.end <= end);
  return found.find((place) => isFree(place) && standsAlone(place, heap)) ?? found.find(isShared) ?? found[0];
}

function standsAlone({ start, end }: Place, heap: string): boolean {
  return /(?:^|[\n\p{P}\p{S}])\s*$/u.test(heap.slice(0, start)) && /^\s*(?:$|[\n\p{P}\p{S}])/u.test(heap.slice(end));
}

/** Everywhere these words stand in the heap. Blank space, capitals and the shape of the quotes make no difference. */
function placesOf(words: string, heap: string): Place[] {
  if (!saysSomething(words)) return [];
  const pattern = words
    .trim()
    .replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
    .replace(/['’‘]/g, "['’‘]")
    .replace(/["“”„]/g, '["“”„]')
    .replace(/\s+/g, '\\s+');
  const everywhere = heap.matchAll(new RegExp(NOT_IN_A_WORD + pattern + NOT_IN_A_WORD, 'giu'));
  return Array.from(everywhere, (match) => ({ start: match.index, end: match.index + match[0].length }));
}
