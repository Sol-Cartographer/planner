/**
 * The vault tidy: where a task's note sits, and whether to ask about notes made before it.
 *
 * A task's note sits on one of two shelves. Its `done` field is the truth and the shelf only
 * follows it, so every reader reads both shelves and nothing breaks when a note is on the "wrong"
 * one. Notes that existed before the tidy are moved only after the person has said yes.
 */

import type { Task } from './types.ts';

/** The folder a task's note sits in: `tasks` while it is open, `archive` once it is finished. */
export type Shelf = 'tasks' | 'archive';

/** The ids of the task notes on each shelf. An id can be on both when a note was made by hand or by an older version on another device. */
export interface Shelves {
  tasks: readonly string[];
  archive: readonly string[];
}

/** The notes that are not on the shelf their task belongs on, by where they should go. */
export interface TidyMoves {
  toArchive: string[];
  toTasks: string[];
}

export type TidyAnswer = 'unasked' | 'yes' | 'notNow';

/** What the person answered about tidying notes that already existed, and the plugin version they answered in. */
export interface TidyConsent {
  answer: TidyAnswer;
  version: string;
}

export const NO_TIDY_CONSENT: TidyConsent = { answer: 'unasked', version: '' };

/** What the question would move. */
export interface TidyOffer {
  finished: number;
  dailyLogs: number;
}

/** The shelf a task's note belongs on. */
export function shelfFor(task: Task): Shelf {
  return task.done === null ? 'tasks' : 'archive';
}

/** The shelf a note is moved from on its way to this one. */
export function otherShelf(shelf: Shelf): Shelf {
  return shelf === 'tasks' ? 'archive' : 'tasks';
}

/** An id as most file systems compare note names: `Call Sam` and `call sam` are one note. */
function fold(id: string): string {
  return id.toLowerCase();
}

function folded(ids: readonly string[]): Set<string> {
  return new Set(ids.map(fold));
}

/** Whether a note of this name is among these ids, compared as a file system would. */
export function holdsId(ids: readonly string[], id: string): boolean {
  return folded(ids).has(fold(id));
}

/**
 * The archive notes that are tasks in their own right. When both shelves hold a note of the same
 * name, the one under `tasks` is the task and the archive's copy is left out, so there is one task per id.
 */
export function withoutShadowed(archiveIds: readonly string[], taskIds: readonly string[]): string[] {
  const onTasks = folded(taskIds);
  return archiveIds.filter((id) => !onTasks.has(fold(id)));
}

/**
 * The moves that would put every note on its task's shelf, in the order of `tasks`.
 * An id on both shelves is never moved: a move must never overwrite or rename a note.
 */
export function planMoves(tasks: readonly Task[], shelves: Shelves): TidyMoves {
  const on: Record<Shelf, Set<string>> = { tasks: folded(shelves.tasks), archive: folded(shelves.archive) };
  const boundFor = (shelf: Shelf): string[] =>
    tasks
      .filter((task) => shelfFor(task) === shelf && on[otherShelf(shelf)].has(fold(task.id)) && !on[shelf].has(fold(task.id)))
      .map((task) => task.id);
  return { toArchive: boundFor('archive'), toTasks: boundFor('tasks') };
}

/** The question to put to the person, or null when there is nothing it would move. */
export function tidyOffer(finished: number, dailyLogs: number): TidyOffer | null {
  return finished === 0 && dailyLogs === 0 ? null : { finished, dailyLogs };
}

/**
 * Whether to ask about tidying the notes that already existed. "Not now" is respected until the
 * next version, so the question comes back at most once per update and never nags; "yes" settles it.
 */
export function shouldAskTidy(consent: TidyConsent, version: string): boolean {
  if (consent.answer === 'unasked') return true;
  return consent.answer === 'notNow' && consent.version !== version;
}
