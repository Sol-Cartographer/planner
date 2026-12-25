/**
 * Today's run: the one to three tasks the user is asked to face today.
 *
 * A full list is what overwhelms; a run is short enough to look at without
 * flinching, and its size follows the energy the user says they have.
 */

import { stepFor } from './minitasks.ts';
import { isDreaded, isUntouchedDread, rankTasks } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Energy, RunCard, Task } from './types.ts';

/** How many tasks a run holds at each energy level. */
export const RUN_SIZE: Record<Energy, number> = { low: 1, normal: 2, strong: 3 };

/** Length of the first timer on a task: five minutes, short enough to agree to. */
export const FIRST_TIMER_SECONDS = 300;

/** Length of the timer when the only job is to look at the task. */
export const LOOK_ONLY_SECONDS = 120;

const SIZE_WITH_WARM_UP = 2;
const SIZE_WITH_BONUS = 3;
const WARM_UP_MAX_MINUTES = 10;
const LOOK_ONLY_PREFIX = 'Only look. ';

/**
 * One task as a card of the run, with the next of its mini tasks as the step.
 * A dreaded task that has never been started is "look only": a two-minute timer
 * and a step that asks for nothing but looking, because the first contact is
 * the part being avoided and it has to be made as small as possible. That is
 * its own first step, never the first item of its list, which is already work.
 */
export function toCard(task: Task, role: RunCard['role']): RunCard {
  const lookOnly = isUntouchedDread(task);
  const { step, miniIndex } = lookOnly ? { step: LOOK_ONLY_PREFIX + task.step, miniIndex: null } : stepFor(task);
  return {
    task,
    role,
    step,
    miniIndex,
    seconds: lookOnly ? LOOK_ONLY_SECONDS : FIRST_TIMER_SECONDS,
    dreaded: isDreaded(task),
  };
}

/** The shortest of the given tasks; on equal length the one listed first wins. */
function shortest(tasks: readonly Task[]): Task | undefined {
  return tasks.reduce<Task | undefined>(
    (best, task) => (best === undefined || workMinutes(task) < workMinutes(best) ? task : best),
    undefined,
  );
}

/**
 * The task to begin the run with: the shortest quick task that is not dreaded,
 * so the day opens with something that is certain to get done. When there is no
 * such task, the next most urgent one takes the place.
 */
function pickWarmUp(rankedOthers: readonly Task[]): Task | undefined {
  const quickAndEasy = rankedOthers.filter(
    (task) => workMinutes(task) <= WARM_UP_MAX_MINUTES && !isDreaded(task),
  );
  return shortest(quickAndEasy) ?? rankedOthers[0];
}

/**
 * Builds today's run, in the order it is worked: warm-up, main, bonus.
 * The main task is always the most urgent one; the warm-up exists to get the
 * user moving before it, and the bonus is offered only on a strong day. With
 * fewer available tasks the run is shorter, and a single task is the main one.
 */
export function buildRun(tasks: readonly Task[], energy: Energy, today: Day): RunCard[] {
  const [main, ...others] = rankTasks(tasks, today);
  if (main === undefined) return [];

  const size = RUN_SIZE[energy];
  const warmUp = size >= SIZE_WITH_WARM_UP ? pickWarmUp(others) : undefined;
  const bonus =
    size >= SIZE_WITH_BONUS ? others.find((task) => task !== warmUp) : undefined;

  const cards: RunCard[] = [];
  if (warmUp !== undefined) cards.push(toCard(warmUp, 'warmUp'));
  cards.push(toCard(main, 'main'));
  if (bonus !== undefined) cards.push(toCard(bonus, 'bonus'));
  return cards;
}

/**
 * The run with this task's card first, for a timer that was already running on it when the planner
 * was opened. A card already in the run moves to the front. A task from outside the run takes the
 * front and the last card gives way, so the run stays the size today's energy allows.
 */
export function runLedBy(run: readonly RunCard[], task: Task): RunCard[] {
  const own = run.find((card) => card.task.id === task.id);
  if (own !== undefined) return [own, ...run.filter((card) => card !== own)];
  return [toCard(task, 'main'), ...run.slice(0, Math.max(0, run.length - 1))];
}
