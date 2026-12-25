/** Blocks one at a time: telling them apart, and which of them are still to come. */

import { minuteOfDay } from './alerts.ts';
import { endMinute } from './dayplan.ts';
import type { Block, Day } from './types.ts';

export function sameBlock(one: Block, other: Block): boolean {
  return one.taskId === other.taskId && one.day === other.day && one.time === other.time && one.minutes === other.minutes;
}

/** Whether two lists hold the same blocks, in whatever order. */
export function sameBlocks(one: readonly Block[], other: readonly Block[]): boolean {
  return one.length === other.length && one.every((block) => other.some((candidate) => sameBlock(block, candidate)));
}

/** Whether a block has not begun yet. */
export function isAhead(block: Block, today: Day, now: number): boolean {
  return block.day > today || (block.day === today && (minuteOfDay(block.time) ?? 0) > now);
}

/** The first block of a task that is not over yet, today or later. */
export function nextBlock(blocks: readonly Block[], taskId: string, today: Day, now: number): Block | null {
  const isOver = (block: Block) => block.day < today || (block.day === today && endMinute(block) <= now);
  const toCome = blocks.filter((block) => block.taskId === taskId && !isOver(block));
  return toCome.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time))[0] ?? null;
}
