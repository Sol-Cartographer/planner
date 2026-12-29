/** What the screens draw, and what the session needs from the app it runs inside. */

import type { AiProvider } from '../ai/provider.ts';
import { minuteAt, toDay } from '../core/dates.ts';
import type { HeapTask } from '../core/heap.ts';
import type { TidyConsent, TidyOffer } from '../core/tidy.ts';
import type { TimerKind } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Block, Day, Outside, Progress, Reward, RunCard, Task } from '../core/types.ts';
import type { HeapWay, Look } from '../settings.ts';
import type { Draft } from './draft.ts';
import type { RingList } from './ringlist.ts';
import type { Surroundings } from './surroundings.ts';

export type Mode = 'calm' | 'day' | 'full';

/**
 * Where the card on screen is: waiting, being worked on, just won, or `asked`, when its timer was
 * found long ended with nobody watching.
 */
export type Phase = 'card' | 'running' | 'won' | 'asked';

/** The sheets about one task, which need not be the card on screen. */
export type SubjectSheet = 'edit' | 'minis' | 'plan';
/** `settings` is for an app that keeps a page of its own for them. Obsidian has a place for that already. */
export type PlainSheet = 'stuck' | 'capture' | 'heap' | 'look' | 'settings' | 'done';
export type Sheet = PlainSheet | SubjectSheet | 'block' | 'gap';

export interface Timer {
  total: number;
  left: number;
  kind: TimerKind;
}

/** What the screens need to ask "Did you get to it?". */
export interface Asked {
  kind: TimerKind;
  /** What the timer was started on. The card can say another step by now. */
  step: string | null;
  /** When the start was, as far as it is kind to say. */
  line: string;
}

/** A free stretch of a day, in minutes from midnight. */
export interface Gap {
  day: Day;
  start: number;
  end: number;
}

/** A task that was found in a heap and is still to be added, or not. */
export interface Found {
  task: HeapTask;
  /** As the person has it. Left blank it is the one that was found. */
  title: string;
  isTicked: boolean;
}

/** "Empty your head": everything on somebody's mind in one text, and the tasks in it. */
export interface Heap {
  /** What stands in its field. */
  text: string;
  found: readonly Found[];
  /** Whether these tasks are shown in place of the field. */
  isChoosing: boolean;
  /** True while tasks are being looked for or added. */
  isBusy: boolean;
  /** What became of the last sorting, where the tasks do not say it. */
  line: string;
}

export interface SessionState {
  ready: boolean;
  /** True once an opening could read every note. Until then something may be missing here. */
  isWhole: boolean;
  today: Day;
  /** The minute of the day it is now. Everything drawn against the clock reads this. */
  minute: number;
  mode: Mode;
  /** Whether Full begins at what is put away and not at its top. */
  atPutAway: boolean;
  phase: Phase;
  sheet: Sheet | null;
  /** The task the edit, minis or plan sheet is about. */
  subject: string | null;
  /** The block the block sheet is about. */
  blockOpen: Block | null;
  /** The free time the gap sheet is about. */
  gap: Gap | null;
  /** Which half of a light and dark pair the Look sheet is showing; null for whichever it is around Focus. */
  showDark: boolean | null;
  look: Look;
  tasks: Task[];
  /** What stands in the field where a thought is typed. */
  draft: string;
  heap: Heap;
  tray: string[];
  /** The person's own appointments for `CALENDAR_DAYS` days from today. Every reader picks its day. */
  appointments: Appointment[];
  /** Time set aside for tasks, the same days. */
  blocks: Block[];
  /** What the connected calendars hold, the same days; empty until read. */
  outside: Outside;
  /** How many connected calendars could not be read. */
  unreadCalendars: number;
  /** The day the Day screen shows; today after every opening. */
  dayShown: Day;
  /** One line on the Day screen about what was just done there; empty when there is nothing to say. */
  dayLine: string;
  /** Whether part of the plan was not set to ring while Obsidian was closed, although it should have been. */
  ringsUnset: boolean;
  progress: Progress;
  /** Today's cards. Fixed once built, so the count on screen does not shift under the person. */
  run: RunCard[];
  /** Index of the card on screen; equal to `run.length` when the run is complete. */
  position: number;
  timer: Timer | null;
  /** Set exactly while `phase` is `asked`. */
  asked: Asked | null;
  /** The short line above the title. */
  status: string;
  /** Counts the times that a thought was kept while the timer runs on this step. From the first on, the line over it leads back to it. */
  thoughtsKept: number;
  /** What the last win paid. */
  reward: Reward | null;
  /** True while the assistant is turning the tray into tasks. */
  sorting: boolean;
  /** A problem worth telling, in plain words. */
  problem: string | null;
  /** True while the status line still announces a "Not today" or a finish that can be taken back. */
  canUndo: boolean;
  /** What was just taken away and can be put back, in words; null when there is nothing. */
  undoLine: string | null;
  /** The tidy question to put to the person, or null when there is nothing to ask. */
  tidyOffer: TidyOffer | null;
  /** True from a successful "Yes, tidy" until the person does anything else. */
  tidied: boolean;
}

/** What the session needs from the app it runs inside (Obsidian, or the browser preview). */
export interface Host {
  now(): Date;
  notify(title: string, body: string): void;
  openTask(id: string): void;
  /** Opens any note by its vault path, used for the note a task was sent from. Left out outside Obsidian, where none can be opened. */
  openNote?(path: string): void;
  /** The half typed thought, which the device keeps and every tab shares. */
  readonly draft: Draft;
  /** The same for a heap, which is another text. */
  readonly heap: Draft;
  heapWay(): HeapWay;
  saveHeapWay(way: HeapWay): void;
  saveLook(look: Look): void;
  /** The configured language model, or null when none is set up. */
  assistant(): AiProvider | null;
  /** Told once a timer has begun and been saved, so that something outside the app can ring at its end. */
  timerStarted(seconds: number): void;
  /** What the connected calendars hold on these days. Never rejects. */
  outside(from: Day, to: Day): Promise<{ outside: Outside; unread: number }>;
  calendarConnected(): boolean;
  /** Takes the person to where a calendar is connected. */
  connectCalendar(): void;
  /** The part of a day that may be planned, as `HH:MM`. */
  planHours(): { from: string; until: string };
  /** How long Start usually runs, in minutes. */
  startMinutes(): number;
  /** How long "Keep going" runs, in minutes; null while it grows with the person. */
  keepGoingMinutes(): number | null;
  /** The plugin's version; "Not now" to the tidy question is remembered against it. */
  version(): string;
  tidyConsent(): TidyConsent;
  saveTidyConsent(consent: TidyConsent): void;
  /** Light or dark, and the theme of the app, for a look that follows them. */
  surroundings?(): Surroundings;
  /** Opens the app's own page of settings for Focus. */
  openSettings?(): void;
  /** When reminders come, as Full says it under the appointments. Left out in Obsidian, where they need it to be open. */
  aboutReminders?(): string;
  /** What has to ring while the app is closed, for all tabs. Left out by one that rings by itself. */
  readonly rings?: RingList;
}

/** The lines above the title. */
export const STATUS = {
  first: 'One small beginning',
  returning: 'Welcome back',
  planned: 'Planned for now',
  next: 'Next up',
  another: 'Another one',
  smaller: 'Made smaller',
  firstCard: 'Your first card',
  onlyOne: 'Nothing else is waiting',
  putAway: 'Back tomorrow',
  saved: 'Saved.',
  savedToday: 'Saved. It is in today’s run.',
  savedAway: 'Saved. It is put away for now.',
  finished: 'Finished. That one is done.',
  kept: 'Kept for later',
  edited: 'Card changed',
  notYet: 'Ready when you are',
  letGo: 'Let go',
  gone: 'That task is gone, so its card went too.',
} as const;

/**
 * What closes the sheet that was open `then`, for after a save that took its time. Nothing when another
 * was opened meanwhile, because something may be half typed in that one.
 */
export function closing(then: SessionState, now: SessionState): Pick<SessionState, 'sheet'> | null {
  const isStillOpen =
    then.sheet === now.sheet && then.subject === now.subject && then.gap === now.gap && then.blockOpen === now.blockOpen;
  return isStillOpen ? { sheet: null } : null;
}

/** The state before anything has been read. */
export function unopened(look: Look, now: Date): SessionState {
  const today = toDay(now);
  return {
    ready: false,
    isWhole: false,
    today,
    minute: minuteAt(now),
    mode: 'calm',
    atPutAway: false,
    phase: 'card',
    sheet: null,
    subject: null,
    blockOpen: null,
    gap: null,
    showDark: null,
    look,
    tasks: [],
    draft: '',
    heap: { text: '', found: [], isChoosing: false, isBusy: false, line: '' },
    tray: [],
    appointments: [],
    blocks: [],
    outside: { appointments: [], allDay: [] },
    unreadCalendars: 0,
    dayShown: today,
    dayLine: '',
    ringsUnset: false,
    progress: DEFAULT_PROGRESS,
    run: [],
    position: 0,
    timer: null,
    asked: null,
    status: STATUS.first,
    thoughtsKept: 0,
    reward: null,
    sorting: false,
    problem: null,
    canUndo: false,
    undoLine: null,
    tidyOffer: null,
    tidied: false,
  };
}
