/**
 * The data Focus works with.
 *
 * Everything in `core/` is plain data and pure functions: no DOM, no Obsidian,
 * no clock except the one passed in. That keeps the rules testable and lets a
 * later hosted version reuse them unchanged.
 */

/** A calendar day in local time, written `YYYY-MM-DD`. Never UTC. */
export type Day = string;

/**
 * A moment by the clock on the wall, written `YYYY-MM-DDTHH:MM:SS` as Obsidian does, or only its day where nobody gave
 * the time. Never UTC. A later one sorts later.
 */
export type Moment = string;

/** How much the user says they have in them today. It sets the size of the run. */
export type Energy = 'low' | 'normal' | 'strong';

/** The four answers to "What is in the way?". */
export type StuckReason = 'unclear' | 'tooBig' | 'scared' | 'noEnergy';

/** One mini task inside a larger task: a line that can be ticked off on its own. */
export interface MiniTask {
  text: string;
  done: boolean;
  /**
   * What the person wrote under it in the note, line by line exactly as typed, indentation included.
   * It goes wherever the mini task goes. Left out when there is nothing.
   */
  remarks?: readonly string[];
}

export interface Task {
  /** Stable identifier; in the vault this is the note's file name without `.md`. */
  id: string;
  title: string;
  /** One line on why it matters. Shown under the title. */
  why: string;
  /** The first tiny, physical action. */
  step: string;
  /**
   * About how long the whole task takes, in minutes, as the person or the assistant put it; null
   * while nobody has said. The rules then assume a length (`workMinutes`), and the screens say nothing.
   */
  minutes: number | null;
  /** How urgent the person says it is, 1 to 10; null while they have not said. */
  urgency: number | null;
  /** The mini tasks inside it, in the order they are worked; empty for a task that is one thing. */
  miniTasks: readonly MiniTask[];
  due: Day | null;
  /** How often it comes back, in the words of its note: `every week`, `every 2 weeks`. Null for one that is done once. */
  comesBack: string | null;
  /** How long Start runs on it, in minutes; null for as long as usual. */
  timer: number | null;
  /** While set to a future day the task is "put away" and stays out of every list. */
  reviewOn: Day | null;
  /** Name of whoever the user is waiting on; such a task cannot be started. */
  waitingOn: string | null;
  created: Day;
  /** The day it was finished for good, or null while open. One that comes back stays open, and is put away until then. */
  done: Day | null;
  /** When it was finished last, for good or only for that time. */
  lastDone: Moment | null;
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
  /** "Where do you pick this up?": the line from the win screen. */
  pickUp: string;
  /** Vault path of the note this task was sent from, shown on the card as a way back. Null otherwise. */
  source: string | null;
}

/** What is needed to create a task; everything else starts at its default. */
export interface TaskDraft {
  title: string;
  why?: string;
  step?: string;
  minutes?: number | null;
  urgency?: number | null;
  /** The words of its mini tasks, none of them done yet. */
  miniTasks?: readonly string[];
  due?: Day | null;
  waitingOn?: string | null;
  source?: string | null;
  /** The person's own words, to stand in its note as they are where the title does not have them all. */
  body?: string;
}

/** A fixed commitment with a clock time. The day is planned around these. */
export interface Appointment {
  day: Day;
  /** `HH:MM`, 24-hour. */
  time: string;
  title: string;
  /** How long it lasts; null when nobody has said. */
  minutes: number | null;
}

/**
 * Time set aside for a task. A block is a plan and not a promise: unlike an appointment nobody
 * else is waiting, so it can be moved or go by untouched without anything having gone wrong.
 */
export interface Block {
  day: Day;
  /** `HH:MM`, 24-hour. */
  time: string;
  minutes: number;
  /** The id of the task the time is for. */
  taskId: string;
}

/**
 * What a calendar the person has connected holds for some days. It is only ever read: Focus never
 * writes to it, and keeps none of it in the vault.
 */
export interface Outside {
  appointments: readonly Appointment[];
  /** Things that last all day. They take no clock time, so nothing is planned around them. */
  allDay: ReadonlyArray<{ day: Day; title: string }>;
}

/** One card of today's run: a task plus how it should be presented today. */
export interface RunCard {
  task: Task;
  role: 'warmUp' | 'main' | 'bonus';
  /** The step to show: the next open mini task when there is one, or the task's own first step. */
  step: string;
  /** The place in `task.miniTasks` of the mini task the step stands for, so it can be ticked; null when it is not one. */
  miniIndex: number | null;
  /** The most that Start runs on it, in seconds, where a look or a smaller step asks for less than usual; null otherwise. */
  seconds: number | null;
  dreaded: boolean;
  /** When its task had last been done as the card was made. A later time in the note says that it was finished elsewhere since. */
  lastDone: Moment | null;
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
  /** How long "Keep going" has come to run, in minutes (`keepgoing.ts`). */
  keepGoing: number;
  /** How many times in a row it ran to its end, or, below zero, was given up. */
  keepGoingInARow: number;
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
  keepGoing: 10,
  keepGoingInARow: 0,
};
