/**
 * What the user earns, and for what.
 *
 * Starting is rewarded, not only finishing, because starting is the hard part.
 * Timber builds the island; stone is rarer and is paid for facing dread.
 * Nothing is ever taken away, and coming back after a gap is itself rewarded.
 */

import { daysBetween } from './dates.ts';
import { isDreaded, isFinishedSince, isUntouchedDread } from './rank.ts';
import type { Day, Energy, Progress, Reward, Task } from './types.ts';

const START_TIMBER = 1;
const FACING_STONE = 1;
const FINISH_TIMBER = 2;
const FINISH_DREADED_STONE = 1;

/** A gap of this many days since the app was last opened counts as coming back. */
export const COMEBACK_AFTER_DAYS = 2;

/** Paid once for returning after a gap, so the first thing a return meets is a welcome, not a backlog. */
export const COMEBACK_REWARD: Reward = { timber: 2, stone: 0, reason: 'For coming back' };

/**
 * The reward for starting a timer on a task, or null when today's start on this
 * task was already rewarded (one per task per day, so restarting a timer cannot
 * be farmed). The first ever start on a dreaded task also pays stone.
 * Must be given the task as it was before `startTask`.
 */
export function rewardForStart(task: Task, today: Day): Reward | null {
  if (task.lastStarted === today) return null;
  if (isUntouchedDread(task)) {
    return { timber: START_TIMBER, stone: FACING_STONE, reason: 'For facing it' };
  }
  return { timber: START_TIMBER, stone: 0, reason: 'For starting' };
}

/**
 * The reward for a "Keep going" timer: what a start pays. The once-a-day rule of `rewardForStart`
 * is left out on purpose. Keep going always follows a start made today, so under that rule it would
 * never pay; and it cannot be farmed, because it is paid only when its 25 minutes end in a win.
 */
export function rewardForKeepingGoing(): Reward {
  return { timber: START_TIMBER, stone: 0, reason: 'For keeping going' };
}

/**
 * The reward for finishing a task, or null when it was finished today already: one per task per day, so that bringing it
 * back cannot be farmed. A dreaded one also pays stone. Must be given the task as it was before `finishTask`.
 */
export function rewardForFinish(task: Task, today: Day): Reward | null {
  if (isFinishedSince(task, today)) return null;
  return {
    timber: FINISH_TIMBER,
    stone: isDreaded(task) ? FINISH_DREADED_STONE : 0,
    reason: 'For finishing',
  };
}

export function applyReward(progress: Progress, reward: Reward): Progress {
  return {
    ...progress,
    timber: progress.timber + reward.timber,
    stone: progress.stone + reward.stone,
  };
}

/**
 * Records that the app was opened today.
 * `returning` is true when the last opening was at least `COMEBACK_AFTER_DAYS`
 * ago; that also makes the comeback reward payable again. On the first opening
 * of a day the energy starts over: low after a gap, so the return is gentle,
 * otherwise normal. Opening again on the same day changes nothing.
 */
export function openDay(
  progress: Progress,
  today: Day,
): { progress: Progress; returning: boolean } {
  const returning =
    progress.lastOpened !== null &&
    daysBetween(progress.lastOpened, today) >= COMEBACK_AFTER_DAYS;
  const energyForNewDay: Energy = returning ? 'low' : 'normal';
  const isNewEnergyDay = progress.energyDay !== today;

  return {
    returning,
    progress: {
      ...progress,
      lastOpened: today,
      energy: isNewEnergyDay ? energyForNewDay : progress.energy,
      energyDay: today,
      comebackPaid: returning ? false : progress.comebackPaid,
    },
  };
}

/**
 * Pays the comeback reward if it is owed.
 * It is owed once per return; `reward` is null when there is nothing to pay.
 */
export function payComeback(progress: Progress): { progress: Progress; reward: Reward | null } {
  if (progress.comebackPaid) return { progress: { ...progress }, reward: null };
  return {
    progress: { ...applyReward(progress, COMEBACK_REWARD), comebackPaid: true },
    reward: { ...COMEBACK_REWARD },
  };
}

/** What a win pays together: the start it began with, when that is owed, and the comeback after a gap. */
export function payWin(progress: Progress, forStart: Reward | null): { progress: Progress; reward: Reward | null } {
  const comeback = payComeback(forStart ? applyReward(progress, forStart) : progress);
  if (!forStart || !comeback.reward) return { ...comeback, reward: forStart ?? comeback.reward };
  const reward = {
    timber: forStart.timber + comeback.reward.timber,
    stone: forStart.stone + comeback.reward.stone,
    reason: `${forStart.reason} · ${comeback.reward.reason}`,
  };
  return { progress: comeback.progress, reward };
}

export function setEnergy(progress: Progress, energy: Energy, today: Day): Progress {
  return { ...progress, energy, energyDay: today };
}
