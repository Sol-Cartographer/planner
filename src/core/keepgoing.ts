/** How long "Keep going" runs: as long as the person has lately kept it up. */

import { LONGEST_SUGGESTED_BLOCK_MINUTES } from './dayplan.ts';
import type { Progress } from './types.ts';

/** How many in a row it takes until it changes, and by how much. */
const RAN_OUT_FOR_MORE = 3;
const GIVEN_UP_FOR_LESS = 2;
const STEP_MINUTES = 2;

/** Never less than Start usually runs, and never more than Focus suggests in one go. */
function inRange(minutes: number, startMinutes: number): number {
  return Math.min(Math.max(minutes, startMinutes), LONGEST_SUGGESTED_BLOCK_MINUTES);
}

export function keepGoingMinutes({ keepGoing }: Progress, startMinutes: number): number {
  return inRange(keepGoing, startMinutes);
}

/** What is known after a stretch that ran to its end, or was given up. */
export function afterStretch(progress: Progress, end: 'ranOut' | 'givenUp', startMinutes: number): Progress {
  const { keepGoing, keepGoingInARow } = progress;
  const offered = inRange(keepGoing, startMinutes);
  const inARow = end === 'ranOut' ? Math.max(keepGoingInARow, 0) + 1 : Math.min(keepGoingInARow, 0) - 1;
  if (inARow >= RAN_OUT_FOR_MORE) {
    return { ...progress, keepGoing: inRange(offered + STEP_MINUTES, startMinutes), keepGoingInARow: 0 };
  }
  if (inARow <= -GIVEN_UP_FOR_LESS) {
    // It can be less already, where only Start's length kept the offer up.
    return { ...progress, keepGoing: Math.min(keepGoing, inRange(offered - STEP_MINUTES, startMinutes)), keepGoingInARow: 0 };
  }
  return { ...progress, keepGoingInARow: inARow };
}
