/**
 * Today's run: the one to three tasks the user is asked to face today.
 *
 * A full list is what overwhelms; a run is short enough to look at without
 * flinching, and its size follows the energy the user says they have.
 */

import { stepFor } from './minitasks.ts';
import { isAvailable, isDreaded, isUntouchedDread, rankTasks } from './rank.ts';
import { workMinutes } from './tasks.ts';
import type { Day, Energy, RunCard, Task } from './types.ts';

/** How many tasks a run holds at each energy level. */
export const RUN_SIZE: Record<Energy, number> = { low: 1, normal: 2, strong: 3 };

/** How long Start runs unless the person says otherwise: five minutes, short enough to agree to. */
export const FIRST_TIMER_MINUTES = 5;
export const FIRST_TIMER_SECONDS = FIRST_TIMER_MINUTES * 60;

/** Length of the timer when the only job is to look at the task. */
export const LOOK_ONLY_SECONDS = 120;

const SIZE_WITH_WARM_UP = 2;
const SIZE_WITH_BONUS = 3;
const WARM_UP_MAX_MINUTES = 10;
const LOOK_ONLY_PREFIX = 'Only look. ';

/** The step on a task's card. A look asks for the task's own first step, since the first item of its list is already work. */
function cardStep(task: Task): Pick<RunCard, 'step' | 'miniIndex'> {
  return isUntouchedDread(task) ? { step: LOOK_ONLY_PREFIX + task.step, miniIndex: null } : stepFor(task);
}

/**
 * One task as a card of the run, with the next of its mini tasks as the step.
 * A dreaded task that has never been started is "look only": the first contact
 * is the part being avoided, so it is made as small as possible.
 */
export function toCard(task: Task, role: RunCard['role']): RunCard {
  return {
    task,
    role,
    ...cardStep(task),
    seconds: isUntouchedDread(task) ? LOOK_ONLY_SECONDS : null,
    dreaded: isDreaded(task),
    lastDone: task.lastDone,
  };
}

/** How long Start runs on a card, in seconds. `usual` is how many minutes it runs where the task says nothing else. */
export function startSeconds({ task, seconds }: RunCard, usual: number): number {
  const wanted = (task.timer ?? usual) * 60;
  return Math.min(wanted, seconds ?? wanted);
}

/** Whether two copies of a task ask for the same steps. Remarks under a mini task are not steps. */
function sameSteps(one: Task, other: Task): boolean {
  const list = (task: Task) => JSON.stringify(task.miniTasks.map(({ text, done }) => [text, done]));
  return one.step === other.step && list(one) === list(other);
}

/**
 * The card with the newest copy of its task. The step is drawn again only when the steps themselves
 * changed, so one that "I'm stuck" made smaller survives everything else. A shorter timer stays.
 */
export function withTask(card: RunCard, task: Task): RunCard {
  const step = sameSteps(card.task, task) ? {} : cardStep(task);
  return { ...card, ...step, task, dreaded: isDreaded(task) };
}

/** The run with the newest copy of each task. */
export function withNewest(run: readonly RunCard[], tasks: readonly Task[]): RunCard[] {
  return run.map((card) => withTask(card, tasks.find(({ id }) => id === card.task.id) ?? card.task));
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

/** The run brought up to the size today's energy allows. Cards already in it keep their place. */
export function toppedUp(run: readonly RunCard[], tasks: readonly Task[], energy: Energy, today: Day): RunCard[] {
  if (run.length === 0) return buildRun(tasks, energy, today);
  const inRun = new Set(run.map((card) => card.task.id));
  const room = Math.max(0, RUN_SIZE[energy] - run.length);
  const extra = rankTasks(tasks, today).filter((task) => !inRun.has(task.id));
  return [...run, ...extra.slice(0, room).map((task) => toCard(task, 'bonus'))];
}

/** The run with this task's card on screen: moved up when it is still to come, or else put in, so that no card is lost. */
export function broughtUp(run: readonly RunCard[], position: number, task: Task): RunCard[] {
  const waiting = run.find((card, index) => index >= position && card.task.id === task.id);
  const others = run.filter((card) => card !== waiting);
  return [...others.slice(0, position), waiting ?? toCard(task, 'main'), ...others.slice(position)];
}

/** The run with a card back in its place, from where it was taken out or has been dealt with. */
export function withCardBack(run: readonly RunCard[], place: number, card: RunCard): RunCard[] {
  const isDealtWith = run[place]?.task.id === card.task.id;
  return [...run.slice(0, place), card, ...run.slice(isDealtWith ? place + 1 : place)];
}

/** The run without this task's card, unless the card was already dealt with. */
export function withoutCard(run: readonly RunCard[], position: number, id: string): RunCard[] {
  return run.filter((card, index) => index < position || card.task.id !== id);
}

/** The run without the cards still to be dealt with whose task was finished, put away or left waiting on someone. */
export function withoutIdleCards(run: readonly RunCard[], position: number, today: Day): RunCard[] {
  return run.filter((card, index) => index < position || isAvailable(card.task, today));
}
