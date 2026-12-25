/** What the session has to be told when files change, worked out from what is reported about each. */

import { taskIdAt } from '../store/notes.ts';
import type { FocusSession } from './session.ts';

/** Where a file was and where it is now, as paths in the Focus folder; null for nowhere in it. */
export interface FileReport {
  before: string | null;
  after: string | null;
}

/** Each thing once. */
export interface NoteNews {
  renamed: Array<{ from: string; to: string }>;
  /** The tasks whose note was made, changed or deleted. */
  changed: string[];
  /** The plan or the appointments changed. */
  plan: boolean;
}

const PLAN_NOTES: ReadonlySet<string | null> = new Set(['plan.md', 'appointments.md']);

/** Renames are told first, or a card would leave because its old note is gone. */
export async function tellOfChanges(session: FocusSession, reports: readonly FileReport[]): Promise<void> {
  const { renamed, changed, plan } = newsIn(reports);
  for (const { from, to } of renamed) await session.noteRenamed(from, to);
  for (const id of changed) await session.noteChanged(id);
  if (plan) await session.planChanged();
}

/** The news in these reports, which are in the order they came. */
export function newsIn(reports: readonly FileReport[]): NoteNews {
  const renamed: NoteNews['renamed'] = [];
  const changed = new Set<string>();
  for (const { before, after } of followed(reports)) {
    const from = idAt(before);
    const to = idAt(after);
    const id = to ?? from;
    if (from !== null && to !== null && from !== to) renamed.push({ from, to });
    else if (id !== null) changed.add(id);
  }
  return {
    renamed,
    changed: [...changed],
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
