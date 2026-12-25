/** What the session has to be told when files change, worked out from what Obsidian reports about each. */

import { taskIdAt } from '../store/notes.ts';

/** Where a file was and where it is now, as paths in the Focus folder; null for nowhere in it. */
export interface FileReport {
  before: string | null;
  after: string | null;
}

/** Each thing once. Renames are to be told first, or a card would leave because its old note is gone. */
export interface NoteNews {
  renamed: Array<{ from: string; to: string }>;
  changed: string[];
  gone: string[];
  /** The plan or the appointments changed. */
  plan: boolean;
}

const PLAN_NOTES: ReadonlySet<string | null> = new Set(['plan.md', 'appointments.md']);

/** The news in these reports, which are in the order they came. */
export function newsIn(reports: readonly FileReport[]): NoteNews {
  const renamed: NoteNews['renamed'] = [];
  const changed = new Set<string>();
  const gone = new Set<string>();
  for (const { before, after } of followed(reports)) {
    const from = idAt(before);
    const to = idAt(after);
    if (from !== null && to !== null && from !== to) renamed.push({ from, to });
    else if (to !== null) changed.add(to);
    else if (from !== null) gone.add(from);
  }
  return {
    renamed,
    changed: [...changed],
    // One that was replaced, or that sync moved to the other shelf, is gone and there at once.
    gone: [...gone].filter((id) => !changed.has(id)),
    plan: reports.some(({ before, after }) => PLAN_NOTES.has(before) || PLAN_NOTES.has(after)),
  };
}

/** One report for each file, from where it was at first to where it is at last. */
function followed(reports: readonly FileReport[]): FileReport[] {
  const files: FileReport[] = [];
  for (const { before, after } of reports) {
    const known = files.find((file) => before !== null && file.after === before);
    if (known) known.after = after;
    else files.push({ before, after });
  }
  return files;
}

function idAt(path: string | null): string | null {
  return path === null ? null : taskIdAt(path);
}
