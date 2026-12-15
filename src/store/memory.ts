/**
 * A store that keeps everything in memory.
 *
 * Used by the tests and the browser preview. It hands out copies and keeps
 * copies, exactly as a store backed by files would, so code that forgets to
 * save a change fails here too instead of passing by accident.
 */

import { newTask } from '../core/tasks.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Progress, Task, TaskDraft } from '../core/types.ts';
import type { Store } from './store.ts';
import { noteIdForTitle } from './tasknote.ts';

/** What a `MemoryStore` starts with; anything left out starts empty. */
export interface MemorySeed {
  tasks?: Task[];
  tray?: string[];
  appointments?: Appointment[];
  progress?: Progress;
}

export interface LogEntry {
  day: Day;
  line: string;
}

export class MemoryStore implements Store {
  /** Every line passed to `appendLog`, in order, so a test can check what was recorded. */
  readonly log: LogEntry[] = [];

  private tasks: Task[];
  private tray: string[];
  private appointments: Appointment[];
  private progress: Progress;

  constructor(seed: MemorySeed = {}) {
    this.tasks = (seed.tasks ?? []).map((task) => ({ ...task }));
    this.tray = [...(seed.tray ?? [])];
    this.appointments = (seed.appointments ?? []).map((appointment) => ({ ...appointment }));
    this.progress = { ...(seed.progress ?? DEFAULT_PROGRESS) };
  }

  async loadTasks(): Promise<Task[]> {
    return this.tasks.map((task) => ({ ...task }));
  }

  /** Creates the task under a new, unique id, as the vault does with note names. */
  async createTask(draft: TaskDraft, today: Day): Promise<Task> {
    const takenIds = new Set(this.tasks.map((task) => task.id));
    const task = newTask(draft, noteIdForTitle(draft.title, takenIds), today);
    this.tasks = [...this.tasks, task];
    return { ...task };
  }

  /** Replaces the task with the same id, or adds the task when the id is new. */
  async saveTask(task: Task): Promise<void> {
    const isKnown = this.tasks.some((existing) => existing.id === task.id);
    this.tasks = isKnown
      ? this.tasks.map((existing) => (existing.id === task.id ? { ...task } : existing))
      : [...this.tasks, { ...task }];
  }

  async loadTray(): Promise<string[]> {
    return [...this.tray];
  }

  /** Adds a thought at the end of the tray. A blank thought is not kept. */
  async addToTray(thought: string): Promise<void> {
    const trimmed = thought.trim();
    if (trimmed !== '') this.tray = [...this.tray, trimmed];
  }

  /** Removes the oldest copy of the thought, so a thought captured twice is still there once. */
  async removeFromTray(thought: string): Promise<void> {
    const index = this.tray.indexOf(thought.trim());
    if (index !== -1) this.tray = this.tray.filter((_, position) => position !== index);
  }

  async loadAppointments(day: Day): Promise<Appointment[]> {
    return this.appointments
      .filter((appointment) => appointment.day === day)
      .map((appointment) => ({ ...appointment }));
  }

  async addAppointment(appointment: Appointment): Promise<void> {
    this.appointments = [...this.appointments, { ...appointment }];
  }

  async loadProgress(): Promise<Progress> {
    return { ...this.progress };
  }

  async saveProgress(progress: Progress): Promise<void> {
    this.progress = { ...progress };
  }

  async appendLog(day: Day, line: string): Promise<void> {
    this.log.push({ day, line });
  }
}
