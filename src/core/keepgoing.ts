/** How long "Keep going" runs: as long as the person has set, or else as long as they have lately kept it up. */

import { LONGEST_SUGGESTED_BLOCK_MINUTES } from './dayplan.ts';
import type { Progress } from './types.ts';

/** What the person has set, in minutes. "Keep going" is null as long as it grows with them. */
export interface TimerLengths {
  startMinutes: number;
  keepGoingMinutes: number | null;
}

/** How many in a row it takes until it changes, and by how much. */
const RAN_OUT_FOR_MORE = 3;
const GIVEN_UP_FOR_LESS = 2;
const STEP_MINUTES = 2;

/** Never less than Start usually runs, and never more than Focus suggests in one go. */
function inRange(minutes: number, { startMinutes }: TimerLengths): number {
  return Math.min(Math.max(minutes, startMinutes), LONGEST_SUGGESTED_BLOCK_MINUTES);
}

/** How long the key offers to run, in minutes. */
export function keepGoingOffer({ keepGoing }: Progress, lengths: TimerLengths): number {
  return lengths.keepGoingMinutes ?? inRange(keepGoing, lengths);
}

/** What is known after a stretch that ran to its end, or was given up. While the person has set a length, nothing grows. */
export function afterStretch(progress: Progress, end: 'ranOut' | 'givenUp', lengths: TimerLengths): Progress {
  if (lengths.keepGoingMinutes !== null) return progress;
  const { keepGoing, keepGoingInARow } = progress;
  const offered = inRange(keepGoing, lengths);
  const inARow = end === 'ranOut' ? Math.max(keepGoingInARow, 0) + 1 : Math.min(keepGoingInARow, 0) - 1;
  if (inARow >= RAN_OUT_FOR_MORE) {
    return { ...progress, keepGoing: inRange(offered + STEP_MINUTES, lengths), keepGoingInARow: 0 };
  }
  if (inARow <= -GIVEN_UP_FOR_LESS) {
    // It can be less already, where only Start's length kept the offer up.
    return { ...progress, keepGoing: Math.min(keepGoing, inRange(offered - STEP_MINUTES, lengths)), keepGoingInARow: 0 };
  }
  return { ...progress, keepGoingInARow: inARow };
}
