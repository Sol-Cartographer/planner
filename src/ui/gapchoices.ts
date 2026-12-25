/** Which tasks a free place is offered to, and what each of them would get there. */

import { placeTasks, planItem } from '../core/dayplan.ts';
import { isAvailable, rankTasks } from '../core/rank.ts';
import type { Block, Task } from '../core/types.ts';
import type { Gap, SessionState } from './sessionstate.ts';

export interface GapChoice {
  task: Task;
  block: Block;
}

export interface GapChoices {
  /** Today's cards that are still waiting, in the order of the run. */
  cards: GapChoice[];
  /** Other tasks that can be worked on that day, most pressing first. */
  others: GapChoice[];
  /** Whether more than these would fit. */
  hasMore: boolean;
}

/** The best `shown` of them all. */
export function gapChoices(
  state: Pick<SessionState, 'run' | 'position' | 'tasks' | 'today' | 'minute'>,
  gap: Gap,
  shown: number,
): GapChoices {
  const { run, position, tasks, today, minute } = state;
  const isToday = gap.day === today;
  const waiting = isToday ? run.slice(position).map((card) => card.task) : [];
  const cards = waiting.filter((task) => isAvailable(task, today));
  const others = rankTasks(tasks, gap.day).filter((task) => !cards.some((card) => card.id === task.id));

  // The sheet can stay open while time passes, and nothing is planned for a moment that is gone.
  const from = isToday ? Math.max(gap.start, minute) : gap.start;
  const choose = (task: Task) => placeTasks([planItem(task)], [], gap.day, from, gap.end).blocks.map((block) => ({ task, block }));
  const all = { cards: cards.flatMap(choose), others: others.flatMap(choose) };
  const first = all.cards.slice(0, shown);
  return { cards: first, others: all.others.slice(0, shown - first.length), hasMore: all.cards.length + all.others.length > shown };
}
