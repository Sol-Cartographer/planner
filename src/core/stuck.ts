/**
 * What Focus offers when the user says they are stuck.
 *
 * Each answer to "What is in the way?" gets one smaller step and a short timer.
 * The reply never argues and never asks for more than the step it names.
 */

import { LOOK_ONLY_SECONDS } from './run.ts';
import type { Energy, StuckReason } from './types.ts';

/** How long Start runs at most on a step that was made smaller. */
const SMALLER_STEP_SECONDS = 5 * 60;

export interface StuckResponse {
  /** The smaller step to show in place of the task's own. */
  step: string;
  /** Length of the timer for that step, in seconds. */
  seconds: number;
  /** Whether the task should now be marked as dreaded. */
  flagDread: boolean;
  /** The energy to switch the day to, or null to leave it as it is. */
  energy: Energy | null;
}

/** The four choices as shown on screen: the sentence, and the short hint of what picking it does. */
export const STUCK_LABELS: Record<StuckReason, { label: string; hint: string }> = {
  unclear: { label: 'Don’t know how to start', hint: 'Ask' },
  tooBig: { label: 'It’s too big', hint: 'Shrink' },
  scared: { label: 'I’m scared of it', hint: '2 min' },
  noEnergy: { label: 'No energy today', hint: 'Rest' },
};

const RESPONSES: Record<StuckReason, StuckResponse> = {
  unclear: {
    step: 'Write the one question you would need answered. That is the whole step.',
    seconds: SMALLER_STEP_SECONDS,
    flagDread: false,
    energy: null,
  },
  tooBig: {
    step: 'Open it and name the first part out loud. Nothing more.',
    seconds: SMALLER_STEP_SECONDS,
    flagDread: false,
    energy: null,
  },
  scared: {
    step: 'Two minutes. Only look at it. Finishing is not allowed.',
    seconds: LOOK_ONLY_SECONDS,
    flagDread: true,
    energy: null,
  },
  noEnergy: {
    step: 'One small touch, then rest on purpose. The rest is held for you.',
    seconds: LOOK_ONLY_SECONDS,
    flagDread: false,
    energy: 'low',
  },
};

/**
 * The reply to one reason for being stuck.
 * Fear marks the task as dreaded, so from then on it is handled gently; no
 * energy lowers the day to a single task, so stopping early is the plan and not
 * a failure.
 */
export function respondToStuck(reason: StuckReason): StuckResponse {
  return { ...RESPONSES[reason] };
}
