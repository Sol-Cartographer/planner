import type { Shelf, Shelves } from '../core/tidy.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Appointment, Day, Progress, Task, TaskDraft } from '../core/types.ts';

/**
 * Where Focus keeps its data.
 *
 * The screens and the rules only ever talk to this interface, so the same app
 * runs on an Obsidian vault (`VaultStore`), in the browser preview and in tests
 * (`MemoryStore`), and later against a server.
 */
export interface Store {
  /** Every task Focus can see, open or finished, from both shelves; one per id. */
  loadTasks(): Promise<Task[]>;
  createTask(draft: TaskDraft, today: Day): Promise<Task>;
  saveTask(task: Task): Promise<void>;

  /** The ids of the task notes on each shelf, so the rules can see which notes are not where their task belongs. */
  loadShelves(): Promise<Shelves>;
  /**
   * Moves the task's note, whole and under the same name (its id), to this shelf, with links to it kept.
   * False when it could not be moved: no such note, or a note of that name already there.
   * Nothing is ever overwritten.
   */
  moveTask(id: string, shelf: Shelf): Promise<boolean>;

  /** Captured thoughts that have not been turned into tasks yet, oldest first. */
  loadTray(): Promise<string[]>;
  addToTray(thought: string): Promise<void>;
  removeFromTray(thought: string): Promise<void>;

  loadAppointments(day: Day): Promise<Appointment[]>;
  addAppointment(appointment: Appointment): Promise<void>;

  loadProgress(): Promise<Progress>;
  saveProgress(progress: Progress): Promise<void>;

  /** The timer that was running when the planner was last seen, or null. There is at most one. */
  loadTimer(): Promise<SavedTimer | null>;
  /** Keeps the running timer, in place of any kept before. */
  saveTimer(timer: SavedTimer): Promise<void>;
  /** Forgets the kept timer. Nothing happens when there is none. */
  clearTimer(): Promise<void>;

  /** Keeps the note that says what is next, for a Home Screen widget to show. Writes nothing when the note already says this. */
  saveNext(text: string): Promise<void>;

  /** Adds one line to the day's log, for example "10:42 started Reply to the landlord". The log is kept by month. */
  appendLog(day: Day, line: string): Promise<void>;
  /** The days that still have a log note of their own, from before the log was kept by month, oldest first. */
  loadDailyLogs(): Promise<Day[]>;
  /**
   * Copies that day's lines into its month's note, then puts the day's note in the vault's trash.
   * False when it could not be done; the day's note is then still there.
   */
  mergeDailyLog(day: Day): Promise<boolean>;
}
