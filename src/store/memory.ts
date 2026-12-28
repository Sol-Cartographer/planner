/**
 * A store that keeps everything in memory.
 *
 * Used by the tests and the browser preview. It hands out copies and keeps
 * copies, exactly as a store backed by files would, so code that forgets to
 * save a change fails here too instead of passing by accident.
 */

import type { RingFiles } from '../core/rings.ts';
import { newTask } from '../core/tasks.ts';
import type { Shelf, Shelves } from '../core/tidy.ts';
import type { SavedTimer } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Block, Day, Progress, Task, TaskDraft } from '../core/types.ts';
import { carriedLines, logNoteName, withDayLines, withLogLine } from './lognote.ts';
import type { Store } from './store.ts';
import { noteIdForTitle } from './tasknote.ts';
import { blockLine, parseBlocks, withDayChanged } from './plannote.ts';
import { between, isSameAppointment, withLinesAtEnd } from './vaultnotes.ts';

/** What a `MemoryStore` starts with; anything left out starts empty. */
export interface MemorySeed {
  tasks?: Task[];
  /** Ids of the seeded tasks whose note starts in the archive. The others start on the tasks shelf, whatever their `done`. */
  archived?: string[];
  tray?: string[];
  appointments?: Appointment[];
  blocks?: Block[];
  progress?: Progress;
  timer?: SavedTimer;
  /** Log notes from before the log was kept by month: the day, and the text of that day's note. */
  dailyLogs?: Record<Day, string>;
}

export interface LogEntry {
  day: Day;
  line: string;
}

export class MemoryStore implements Store {
  /** Every line passed to `appendLog`, in order, so a test can check what was recorded. */
  readonly log: LogEntry[] = [];
  /** The month notes of the log as the vault would hold them: note name, then its text. */
  readonly logNotes = new Map<string, string>();
  /** The text of the plan note as the vault would hold it, so blocks come back from memory just as they would from a file. */
  plan: string;
  /** The names of the daily log notes put in the trash, in the order they went. */
  readonly trashed: string[] = [];
  /** The text of the note that says what is next; null until it is first written. */
  next: string | null = null;
  /** How many times that note's text really changed, so a test can check nothing was written for no reason. */
  nextWrites = 0;
  /** What has to ring while Obsidian is closed, and the copy that a shortcut leaves of what it has set. */
  rings: RingFiles = { list: null, receipt: null };
  /** Every list that was written, in order. */
  readonly ringLists: string[] = [];

  private tasks: Task[];
  /** The ids of the tasks whose note is in the archive; every other task's note is on the tasks shelf. */
  private readonly archived: Set<string>;
  private readonly dailyLogs: Map<Day, string>;
  private tray: string[];
  private appointments: Appointment[];
  private progress: Progress;
  private timer: SavedTimer | null;

  constructor(seed: MemorySeed = {}) {
    this.tasks = (seed.tasks ?? []).map(copyTask);
    this.archived = new Set(seed.archived ?? []);
    this.dailyLogs = new Map(Object.entries(seed.dailyLogs ?? {}));
    this.tray = [...(seed.tray ?? [])];
    this.appointments = (seed.appointments ?? []).map((appointment) => ({ ...appointment }));
    this.plan = withLinesAtEnd('', (seed.blocks ?? []).map(blockLine));
    this.progress = { ...(seed.progress ?? DEFAULT_PROGRESS) };
    this.timer = copyTimer(seed.timer ?? null);
  }

  async loadTasks(): Promise<Task[]> {
    return this.tasks.map(copyTask);
  }

  /** Creates the task under a new, unique id, as the vault does with note names. */
  async createTask(draft: TaskDraft, today: Day): Promise<Task> {
    const takenIds = new Set(this.tasks.map((task) => task.id));
    const task = newTask(draft, noteIdForTitle(draft.title, takenIds), today);
    this.tasks = [...this.tasks, task];
    return copyTask(task);
  }

  /** Changes the task as it is kept here, never as the caller remembers it. The id cannot be changed, and no note is moved. */
  async changeTask(id: string, change: (task: Task) => Task): Promise<Task | null> {
    const kept = this.tasks.find((task) => task.id === id);
    if (kept === undefined) return null;
    const changed = copyTask({ ...change(copyTask(kept)), id });
    this.tasks = this.tasks.map((task) => (task.id === id ? changed : task));
    return copyTask(changed);
  }

  /** Takes the task away and remembers its place, so putting it back leaves everything as it was. */
  async trashTask(id: string): Promise<(() => Promise<void>) | null> {
    const place = this.tasks.findIndex((task) => task.id === id);
    const task = this.tasks[place];
    if (task === undefined) return null;
    this.tasks = this.tasks.filter((other) => other.id !== id);
    const wasArchived = this.archived.delete(id);
    return async () => {
      const taken = new Set(this.tasks.map((other) => other.id));
      const back = { ...task, id: taken.has(id) ? noteIdForTitle(id, taken) : id };
      this.tasks = [...this.tasks.slice(0, place), back, ...this.tasks.slice(place)];
      if (wasArchived) this.archived.add(back.id);
    };
  }

  async loadShelves(): Promise<Shelves> {
    const ids = this.tasks.map((task) => task.id);
    return { tasks: ids.filter((id) => this.shelfOf(id) === 'tasks'), archive: ids.filter((id) => this.shelfOf(id) === 'archive') };
  }

  /** Moves the task's note to the other shelf. False when there is no such task or its note is already there. */
  async moveTask(id: string, shelf: Shelf): Promise<boolean> {
    const isKnown = this.tasks.some((task) => task.id === id);
    if (!isKnown || this.shelfOf(id) === shelf) return false;
    if (shelf === 'archive') this.archived.add(id);
    else this.archived.delete(id);
    return true;
  }

  async loadTray(): Promise<string[]> {
    return [...this.tray];
  }

  async addToTray(thought: string): Promise<void> {
    this.tray = [...this.tray, thought];
  }

  /** Takes the oldest copy of the thought. It is all done at one stroke, so nobody has to wait for a turn as in the vault. */
  async takeFromTray(thought: string, drafts: readonly TaskDraft[], today: Day): Promise<Task[]> {
    const index = this.tray.indexOf(thought);
    if (index === -1) return [];
    this.tray = this.tray.filter((_, position) => position !== index);
    return Promise.all(drafts.map((draft) => this.createTask(draft, today)));
  }

  async loadAppointments(from: Day, to: Day): Promise<Appointment[]> {
    return between(this.appointments, from, to).map((appointment) => ({ ...appointment }));
  }

  async addAppointment(appointment: Appointment): Promise<void> {
    this.appointments = [...this.appointments, { ...appointment }];
  }

  /** Takes out the first copy, so an appointment written down twice is still there once. */
  async removeAppointment(appointment: Appointment): Promise<void> {
    const index = this.appointments.findIndex((kept) => isSameAppointment(kept, appointment));
    if (index !== -1) this.appointments = this.appointments.filter((_, position) => position !== index);
  }

  async loadBlocks(from: Day, to: Day): Promise<Block[]> {
    return parseBlocks(this.plan, from, to);
  }

  async changeBlocks(day: Day, today: Day, change: (blocks: Block[]) => readonly Block[]): Promise<Block[]> {
    this.plan = withDayChanged(this.plan, day, today, change);
    return parseBlocks(this.plan, day, day);
  }

  async loadProgress(): Promise<Progress> {
    return { ...this.progress };
  }

  async changeProgress(change: (progress: Progress) => Progress): Promise<Progress> {
    this.progress = { ...change({ ...this.progress }) };
    return { ...this.progress };
  }

  async loadTimer(): Promise<SavedTimer | null> {
    return copyTimer(this.timer);
  }

  async saveTimer(timer: SavedTimer): Promise<void> {
    this.timer = copyTimer(timer);
  }

  async takeTimer(session: string): Promise<SavedTimer | null> {
    const { timer } = this;
    if (timer?.session !== session) return null;
    this.timer = null;
    return timer;
  }

  /** Keeps the text, and counts a write only when it differs from what the note already says. */
  async saveNext(text: string): Promise<void> {
    if (text === this.next) return;
    this.next = text;
    this.nextWrites += 1;
  }

  async loadRings(): Promise<RingFiles> {
    return { ...this.rings };
  }

  async changeRings(change: (list: string | null) => string | null): Promise<void> {
    const list = change(this.rings.list);
    if (list === null || list === this.rings.list) return;
    this.rings.list = list;
    this.ringLists.push(list);
  }

  /** Records the line, and writes it into the month's note as the vault does. */
  async appendLog(day: Day, line: string): Promise<void> {
    this.log.push({ day, line });
    this.changeLogNote(day, (text) => withLogLine(text, day, line));
  }

  async loadDailyLogs(): Promise<Day[]> {
    return [...this.dailyLogs.keys()].sort();
  }

  /** Carries the day's old note into its month's note and puts the old note in the trash. False when the day has none. */
  async mergeDailyLog(day: Day): Promise<boolean> {
    const daily = this.dailyLogs.get(day);
    if (daily === undefined) return false;
    this.changeLogNote(day, (text) => withDayLines(text, day, carriedLines(daily)));
    this.dailyLogs.delete(day);
    this.trashed.push(day);
    return true;
  }

  private shelfOf(id: string): Shelf {
    return this.archived.has(id) ? 'archive' : 'tasks';
  }

  /** Rewrites the month note that holds the day, starting from an empty note when there is none yet. */
  private changeLogNote(day: Day, change: (text: string) => string): void {
    const name = logNoteName(day);
    this.logNotes.set(name, change(this.logNotes.get(name) ?? ''));
  }
}

/** A task and the mini tasks inside it, copied, so neither side can change the other's. */
function copyTask(task: Task): Task {
  return { ...task, miniTasks: task.miniTasks.map((mini) => ({ ...mini })) };
}

/** A timer and the reward inside it, copied, so neither side can change the other's. */
function copyTimer(timer: SavedTimer | null): SavedTimer | null {
  return timer === null ? null : { ...timer, reward: timer.reward === null ? null : { ...timer.reward } };
}
