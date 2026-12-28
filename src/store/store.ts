import type { RingFiles } from '../core/rings.ts';
import type { Shelf, Shelves } from '../core/tidy.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Appointment, Block, Day, Progress, Task, TaskDraft } from '../core/types.ts';

/** Thrown for a note whose properties are written so that none of them can be changed by itself, such as `{ title: Call mum }`. */
export class CannotChange extends Error {}

/**
 * Where Focus keeps its data.
 *
 * The screens and the rules only ever talk to this interface, so the same app
 * runs on notes in an Obsidian vault or a plain folder (`NoteStore`), in the browser preview and in
 * tests (`MemoryStore`), and later against a server.
 */
export interface Store {
  /** Every task Focus can see, open or finished, from both shelves; one per id. */
  loadTasks(): Promise<Task[]>;
  createTask(draft: TaskDraft, today: Day): Promise<Task>;
  /**
   * Changes one task. `change` is handed the task as its note says it at that very moment, so nothing
   * the person wrote there since it was loaded is lost, and only what differs in the answer is written.
   * Returns the task as it now is, or null when there is no such note; none is made in its place.
   * A change that gives the same task back writes nothing, which is also how one task is read again.
   * Rejects when the note could not be read or written, and the note is then as it was.
   */
  changeTask(id: string, change: (task: Task) => Task): Promise<Task | null>;
  /**
   * Puts the task's note in the trash, where the person can still find it, and gives back the way to
   * undo that: a function that puts the note back where it was, word for word. Null when there is no such note.
   */
  trashTask(id: string): Promise<(() => Promise<void>) | null>;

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
  /** Puts a thought of one line at the end. */
  addToTray(thought: string): Promise<void>;
  /**
   * The one way out of the tray: makes a task of each draft, then takes the thought out, and returns the tasks. With no
   * drafts it is only taken out. One thought goes after the other, whichever tab asks, and one that is not in the tray
   * any more makes no task. Rejects when something could not be written, and the thought is then still there.
   */
  takeFromTray(thought: string, drafts: readonly TaskDraft[], today: Day): Promise<Task[]>;

  /** The appointments on these days, both included. */
  loadAppointments(from: Day, to: Day): Promise<Appointment[]>;
  addAppointment(appointment: Appointment): Promise<void>;
  /** Takes one appointment out again. Nothing happens when it is not there. */
  removeAppointment(appointment: Appointment): Promise<void>;

  /**
   * Time set aside for tasks on these days, both included. Some may be for a task that is not
   * known: one that was deleted since, or something the person wrote in the plan by hand.
   */
  loadBlocks(from: Day, to: Day): Promise<Block[]>;
  /**
   * Changes the blocks of one day. `change` is handed the blocks that day has at that very moment,
   * so nothing written by hand since they were loaded is lost, and gives back all the blocks the
   * day should have. What it leaves out goes, so blocks whose task is not known belong in it too.
   * Plans of days before `today` go at the same time. Returns the day's blocks as they now are.
   */
  changeBlocks(day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): Promise<Block[]>;

  loadProgress(): Promise<Progress>;
  /**
   * Changes the island and today's energy. `change` is handed them as the note says them at that very
   * moment, so what another view or device earned meanwhile is never written over. Returns them as
   * they now are. A change that gives the same back writes nothing.
   */
  changeProgress(change: (progress: Progress) => Progress): Promise<Progress>;

  /** The timer that was running when the planner was last seen, or null. There is at most one. */
  loadTimer(): Promise<SavedTimer | null>;
  /** Keeps the running timer, in place of any kept before. */
  saveTimer(timer: SavedTimer): Promise<void>;
  /** Forgets the kept timer and hands it over: to one alone, however many ask in the same moment. Null when another one is kept, or none. */
  takeTimer(session: string): Promise<SavedTimer | null>;

  /** Keeps the note that says what is next, for a Home Screen widget to show. Writes nothing when the note already says this. */
  saveNext(text: string): Promise<void>;

  /** What has to ring while Obsidian is closed, and what a shortcut has set of it, as their files say it. */
  loadRings(): Promise<RingFiles>;
  /** Changes what has to ring. `change` is handed what the file says, null when there is none, and gives what it is to say, or null to leave it. */
  changeRings(change: (list: string | null) => string | null): Promise<void>;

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
