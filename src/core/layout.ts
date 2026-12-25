/** Laying tasks out on a day around everything that stays, and when it is worth doing again. */

import { busyStretches, endMinute, placeTasks } from './dayplan.ts';
import { dayRows, tasksToReplan } from './dayrows.ts';
import type { PlanItem } from './dayplan.ts';
import type { DayInput, DayRow } from './dayrows.ts';
import type { Block } from './types.ts';

/** What came of laying out a day. */
export interface LaidDay {
  /** Every block the day should have now. */
  blocks: Block[];
  /** Those that are new. */
  placed: Block[];
  /** Those that were taken out to be placed anew. */
  replaced: Block[];
  unplaced: PlanItem[];
}

/** Sets time aside for these tasks around what has a line on that day, from now on when it is today. */
export function layOut(input: DayInput, items: readonly PlanItem[]): LaidDay {
  const rows = dayRows(input);
  const appointments = rows.flatMap((row) => (row.kind === 'appointment' ? [row.appointment] : []));
  const blocks = rows.flatMap((row) => (row.kind === 'block' ? [row.block] : []));
  const from = Math.max(input.from, input.now ?? 0);
  const laid = placeTasks(items, busyStretches(appointments, blocks), input.day, from, input.until);
  return { blocks: [...input.blocks, ...laid.blocks], placed: laid.blocks, replaced: [], unplaced: laid.unplaced };
}

/** Lays the untouched blocks and those still ahead out again from now. Everything else in the plan stays as it is. */
export function layOutAgain(input: DayInput): LaidDay {
  const items = tasksToReplan(input.blocks, input.tasks, input.day, input.now ?? 0);
  const replaced = dayRows(input).flatMap((row) => (row.kind === 'block' && isOpenToChange(row) ? [row.block] : []));
  const staying = input.blocks.filter((block) => !replaced.includes(block));
  return { ...layOut({ ...input, blocks: staying }, items), replaced };
}

/** Whether laying out again would help: a block went by untouched, or one still ahead overlaps something else. */
export function needsLayingOut(rows: readonly DayRow[]): boolean {
  const entries = rows.filter((row) => row.kind !== 'free');
  return entries.some(
    (row) =>
      row.kind === 'block' &&
      isOpenToChange(row) &&
      (row.standing === 'gone' || entries.some((other) => other !== row && overlap(row, other))),
  );
}

type Entry = Exclude<DayRow, { kind: 'free' }>;

function isOpenToChange(row: Extract<DayRow, { kind: 'block' }>): boolean {
  return row.standing === 'gone' || row.standing === 'ahead';
}

function overlap(one: Entry, other: Entry): boolean {
  // An appointment nobody gave a length has no end of its own.
  const end = (entry: Entry) => (entry.kind === 'block' ? entry.end : endMinute(entry.appointment));
  return one.start < end(other) && other.start < end(one);
}
