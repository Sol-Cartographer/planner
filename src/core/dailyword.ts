/**
 * A word a day for whoever forgets the planner, too: one small thing to begin with. It is laid for three days, and anew
 * whenever Focus is opened, so it stops by itself. What rings for ever is soon swiped away unread.
 */

import { minuteOfDay } from './alerts.ts';
import type { Reminder } from './alerts.ts';
import { addDays } from './dates.ts';
import { buildRun } from './run.ts';
import type { Day, RunCard, Task } from './types.ts';

export interface DailyWord extends Reminder {
  day: Day;
  /** The task it offers; null for the last one, which offers none. */
  taskId: string | null;
}

const LAST_WORD = {
  title: 'Everything is where you left it',
  body: 'Focus keeps quiet until you look in.',
  line: 'Everything is where you left it',
  taskId: null,
};

function offer({ task, step }: RunCard) {
  const body = `${task.title}: ${step}`;
  return { title: 'One small step', body, line: `One small step: ${body}`, taskId: task.id };
}

/** None for today, on which Focus was opened, and none for a day on which nothing can be started. A blank time means none at all. */
export function dailyWords(time: string, tasks: readonly Task[], today: Day): DailyWord[] {
  const at = minuteOfDay(time);
  if (at === null) return [];
  const days = [1, 2, 3].map((later) => addDays(today, later));
  return days.flatMap((day) => {
    // Every day begins at normal energy, so this is the card it opens with.
    const [card] = buildRun(tasks, 'normal', day);
    if (card === undefined) return [];
    const words = day === days.at(-1) ? LAST_WORD : offer(card);
    return [{ at, key: `${day} daily word`, day, ...words }];
  });
}
