/** One text that holds every note of the planner, to keep somewhere safe and to bring everything back from. */

import { parseDay } from '../core/dates.ts';
import type { Day } from '../core/types.ts';
import type { Files } from './files.ts';

/** The texts of notes by their paths in the Focus folder. */
export type Notes = Readonly<Record<string, string>>;

/** A copy as it is read back. */
export interface Backup {
  made: Day;
  notes: Notes;
}

const FOLDERS = ['tasks', 'archive', 'log'];

/** `next.md` and `timer.md` only say how things stand at this moment, so they are not worth keeping. */
const SINGLE_NOTES = ['appointments.md', 'island.md', 'plan.md', 'tray.md'];

/** Says that a text is a copy of a planner, and how it is laid out. */
const FORMAT = 1;

/** Where a note of a copy may go. The file can come from anywhere, so nothing in it may lead out of the folder or to a hidden one. */
function isNotePath(path: string): boolean {
  const [folder = '', ...inside] = path.split('/');
  if (inside.length === 0) return SINGLE_NOTES.includes(path);
  return FOLDERS.includes(folder) && path.endsWith('.md') && inside.every((part) => /^[^.\\][^\\]*$/.test(part));
}

/** Every note worth keeping, as it is now. Rejects when one cannot be read, because a copy that is not whole must not pass for one. */
export async function notesIn(files: Files): Promise<Notes> {
  const listed = await Promise.all(FOLDERS.map((folder) => files.list(folder)));
  const paths = [...listed.flat(), ...SINGLE_NOTES];
  const texts = await Promise.all(paths.map(async (path) => [path, await files.read(path)] as const));
  return Object.fromEntries(texts.filter((entry): entry is [string, string] => entry[1] !== null));
}

export function backupText(notes: Notes, made: Day): string {
  return `${JSON.stringify({ focus: FORMAT, made, notes }, null, 2)}\n`;
}

/** The copy in a text made by `backupText`; null for any other text, and for a copy with nothing in it. */
export function backupIn(text: string): Backup | null {
  let copy: { focus?: unknown; made?: unknown; notes?: unknown } | null;
  try {
    copy = JSON.parse(text);
  } catch {
    return null;
  }
  if (copy?.focus !== FORMAT || typeof copy.notes !== 'object' || copy.notes === null) return null;
  const made = parseDay(String(copy.made));
  const entries = Object.entries(copy.notes);
  const isSound = entries.every(([path, note]) => isNotePath(path) && typeof note === 'string');
  return isSound && entries.length > 0 && made !== null ? { made, notes: copy.notes as Notes } : null;
}

/**
 * Makes the planner say what these notes say, and nothing else. What it held before goes to the
 * trash first, where the person can find it, and is given back so that all of this can be undone.
 */
export async function bringBack(files: Files, notes: Notes): Promise<Notes> {
  const before = await notesIn(files);
  const paths = new Set([...Object.keys(before), ...Object.keys(notes)]);
  for (const path of paths) {
    const text = notes[path] ?? null;
    if (text === (before[path] ?? null)) continue;
    await files.trash(path);
    await files.change(path, () => text);
  }
  return before;
}
