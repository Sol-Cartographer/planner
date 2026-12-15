/**
 * The data Focus works with.
 *
 * Everything in `core/` is plain data and pure functions: no DOM, no Obsidian,
 * no clock except the one passed in. That keeps the rules testable and lets a
 * later hosted version reuse them unchanged.
 */

/** A calendar day in local time, written `YYYY-MM-DD`. Never UTC. */
export type Day = string;

/** How much the user says they have in them today. It sets the size of the run. */
export type Energy = 'low' | 'normal' | 'strong';

/** The four answers to "What is in the way?". */
export type StuckReason = 'unclear' | 'tooBig' | 'scared' | 'noEnergy';

export interface Task {
  /** Stable identifier; in the vault this is the note's file name without `.md`. */
  id: string;
  title: string;
  /** One line on why it matters. Shown under the title. */
  why: string;
  /** The first tiny, physical action. */
  step: string;
  /** Estimate of the whole task, in minutes. */
  minutes: number;
  due: Day | null;
  /** While set to a future day the task is "put away" and stays out of every list. */
  reviewOn: Day | null;
  /** Name of whoever the user is waiting on; such a task cannot be started. */
  waitingOn: string | null;
  created: Day;
  /** The day it was finished, or null while open. */
  done: Day | null;
  /** How many times it was skipped. Two or more marks it as dreaded. */
  deferrals: number;
  /** The last day a skip was counted, so one day adds at most one. */
  lastDeferred: Day | null;
  /** Set by the user ("ugh"); `isDreaded` also derives it from deferrals. */
  flaggedDread: boolean;
  /** How bad the user expected it to feel, 1 to 10, asked before a dreaded task. */
  expected: number | null;
  /** How it actually felt, 1 to 10, asked after. */
  felt: number | null;
  /** How many times a timer was started on it. */
  starts: number;
  /** The last day a start earned a reward, so one day rewards one start per task. */
  lastStarted: Day | null;
  /** "Where do I pick this up?" Free text kept in the body of the note. */
  pickUp: string;
  /** Vault path of the note this task was sent from, shown on the card as a way back. Null otherwise. */
  source: string | null;
}

/** What is needed to create a task; everything else starts at its default. */
export interface TaskDraft {
  title: string;
  why?: string;
  step?: string;
  minutes?: number;
  due?: Day | null;
  waitingOn?: string | null;
  source?: string | null;
}

/** A fixed commitment with a clock time. The run is planned around these. */
export interface Appointment {
  day: Day;
  /** `HH:MM`, 24-hour. */
  time: string;
  title: string;
}

/** One card of today's run: a task plus how it should be presented today. */
export interface RunCard {
  task: Task;
  role: 'warmUp' | 'main' | 'bonus';
  /** The step to show. Differs from `task.step` when the task is dreaded and untouched. */
  step: string;
  /** Length of the first timer, in seconds. */
  seconds: number;
  dreaded: boolean;
}

/** Materials only ever increase. Nothing on the island decays or is taken away. */
export interface Progress {
  timber: number;
  stone: number;
  /** The last day the app was opened, used to greet a return after a gap. */
  lastOpened: Day | null;
  /** The energy chosen for `energyDay`; a new day starts again at normal. */
  energy: Energy;
  energyDay: Day | null;
  /** Whether the comeback reward for the current return has been paid. */
  comebackPaid: boolean;
}

/** A reward paid for one action, with the reason shown to the user. */
export interface Reward {
  timber: number;
  stone: number;
  reason: string;
}

/** One building on the island and how far along it is. */
export interface Structure {
  id: 'lighthouse' | 'hut' | 'dock' | 'garden' | 'observatory';
  name: string;
  stages: number;
  built: number;
}

export const DEFAULT_PROGRESS: Progress = {
  timber: 0,
  stone: 0,
  lastOpened: null,
  energy: 'normal',
  energyDay: null,
  comebackPaid: true,
};
