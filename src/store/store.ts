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
  loadTasks(): Promise<Task[]>;
  createTask(draft: TaskDraft, today: Day): Promise<Task>;
  saveTask(task: Task): Promise<void>;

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

  /** Adds one line to the day's log, for example "10:42 started Reply to the landlord". */
  appendLog(day: Day, line: string): Promise<void>;
}
