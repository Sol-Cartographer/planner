/** Sessions to test with, over notes held in memory and with a clock that is moved by hand. */

import { afterEach } from 'node:test';

import type { AiProvider } from '../../src/ai/provider.ts';
import { USUAL_START_MINUTES } from '../../src/core/run.ts';
import type { TaskEdit } from '../../src/core/tasks.ts';
import { NO_TIDY_CONSENT } from '../../src/core/tidy.ts';
import type { TidyConsent } from '../../src/core/tidy.ts';
import type { SavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Outside, Progress, Task } from '../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import type { LayoutId, Look } from '../../src/settings.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { MemorySeed } from '../../src/store/memory.ts';
import { Draft } from '../../src/ui/draft.ts';
import { fieldsOf } from '../../src/ui/editing.ts';
import type { RingList } from '../../src/ui/ringlist.ts';
import { FocusSession } from '../../src/ui/session.ts';
import type { Surroundings } from '../../src/ui/surroundings.ts';
import { TODAY, makeTask } from '../helpers.ts';

export const TOMORROW = '2026-12-16';

/** The moment every test clock starts at. */
export const NOON = new Date(`${TODAY}T12:00:00`);
export const minutesBeforeNoon = (minutes: number) => new Date(NOON.getTime() - minutes * 60 * 1000);

/** How long Start runs, unless a test says otherwise. */
export const START_SECONDS = USUAL_START_MINUTES * 60;
/** The same for "Keep going", as long as it has not grown. */
export const KEEP_GOING_SECONDS = DEFAULT_PROGRESS.keepGoing * 60;

export const OPENED_TODAY: Progress = { ...DEFAULT_PROGRESS, lastOpened: TODAY, energyDay: TODAY };
export const STRONG_DAY: Progress = { ...OPENED_TODAY, energy: 'strong' };
/** The island of someone who was away for five days. */
export const BEEN_AWAY: Progress = { ...OPENED_TODAY, lastOpened: '2026-12-10', energyDay: '2026-12-10' };

export const URGENT = makeTask({ id: 'urgent', title: 'Urgent', due: TODAY });
export const QUICK = makeTask({ id: 'quick', title: 'Quick', minutes: 5 });
export const LATER = makeTask({ id: 'later', title: 'Later', minutes: 60 });

/** A task with a list, of which the first line is ticked. */
export const PACKING = makeTask({
  id: 'packing',
  title: 'Pack the bag',
  step: 'Open the suitcase.',
  miniTasks: [
    { text: 'Find the charger', done: true },
    { text: 'Fold the shirts', done: false },
    { text: 'Weigh the bag', done: false },
  ],
});

/** Two that come back: one counts from the day it was done, and one has a date. */
export const PLANTS = makeTask({ ...PACKING, id: 'plants', title: 'Water the plants', comesBack: 'every week', pickUp: 'The hall is still dry.' });
export const RENT = makeTask({ id: 'rent', title: 'Pay the rent', comesBack: 'every month', due: TODAY });

/** A store that can be told to refuse everything that writes, as a vault does while a file is locked. */
export class StubbornStore extends MemoryStore {
  refusing = false;

  private answer<T>(write: () => Promise<T>): Promise<T> {
    return this.refusing ? Promise.reject(new Error('The file is locked.')) : write();
  }

  override changeTask(...change: Parameters<MemoryStore['changeTask']>) {
    return this.answer(() => super.changeTask(...change));
  }

  override createTask(...draft: Parameters<MemoryStore['createTask']>) {
    return this.answer(() => super.createTask(...draft));
  }

  override addToTray(thought: string) {
    return this.answer(() => super.addToTray(thought));
  }

  override takeFromTray(...thought: Parameters<MemoryStore['takeFromTray']>) {
    return this.answer(() => super.takeFromTray(...thought));
  }

  override async trashTask(id: string) {
    const putBack = await this.answer(() => super.trashTask(id));
    return putBack && (() => this.answer(putBack));
  }

  override changeProgress(...change: Parameters<MemoryStore['changeProgress']>) {
    return this.answer(() => super.changeProgress(...change));
  }

  override changeBlocks(...change: Parameters<MemoryStore['changeBlocks']>) {
    return this.answer(() => super.changeBlocks(...change));
  }

  override addAppointment(...appointment: Parameters<MemoryStore['addAppointment']>) {
    return this.answer(() => super.addAppointment(...appointment));
  }

  override removeAppointment(...appointment: Parameters<MemoryStore['removeAppointment']>) {
    return this.answer(() => super.removeAppointment(...appointment));
  }
}

/** A store whose app tells of a note that came or went before the store itself has answered. */
export class TellsFirst extends MemoryStore {
  tell: (id: string) => Promise<void> = async () => undefined;

  override async createTask(...draft: Parameters<MemoryStore['createTask']>) {
    const task = await super.createTask(...draft);
    await this.tell(task.id);
    return task;
  }

  override async trashTask(id: string) {
    const putBack = await super.trashTask(id);
    await this.tell(id);
    return putBack && (() => putBack().then(() => this.tell(id)));
  }
}

/** A store with a note that gets another name while a change to it is on its way, which then fails for want of a file. */
export class RenamesMeanwhile extends MemoryStore {
  /** Has the next change to a note find that it is called `to` by now, and the session told of that. */
  renameNext(session: FocusSession, from: string, to: string): void {
    this.meanwhile = async () => {
      this.meanwhile = async () => undefined;
      await renameNote(this, from, to);
      await session.noteRenamed(from, to);
    };
  }

  private meanwhile = async (): Promise<void> => undefined;

  override async changeTask(...change: Parameters<MemoryStore['changeTask']>) {
    await this.meanwhile();
    const changed = await super.changeTask(...change);
    if (!changed) throw new Error('There is no such file.');
    return changed;
  }
}

/** A store that can be told to take its time. What is asked of it then waits, and is written only once it goes on. */
export class SlowStore extends StubbornStore {
  private ready: Promise<void> = Promise.resolve();
  private goOnNow = (): void => undefined;

  wait(): void {
    this.ready = new Promise((resolve) => (this.goOnNow = resolve));
  }

  async goOn(): Promise<void> {
    this.goOnNow();
    await settle();
  }

  override async changeTask(...change: Parameters<MemoryStore['changeTask']>) {
    await this.ready;
    return super.changeTask(...change);
  }

  override async changeBlocks(...change: Parameters<MemoryStore['changeBlocks']>) {
    await this.ready;
    return super.changeBlocks(...change);
  }
}

/** A store that takes a moment to write the timer, as a vault does. */
export class SlowTimer extends MemoryStore {
  override async saveTimer(timer: SavedTimer) {
    await settle();
    await super.saveTimer(timer);
  }
}

export interface SessionOptions extends MemorySeed {
  /** A store to open over, in place of one made from the seed. */
  store?: MemoryStore;
  assistant?: AiProvider | null;
  /** The half typed thought, for several tabs to have the same. */
  draft?: Draft;
  heap?: Draft;
  layout?: LayoutId;
  timerStarted?: (seconds: number) => void;
  /** What was answered about the tidy before this session. */
  consent?: TidyConsent;
  outside?: Outside;
  surroundings?: Surroundings;
  /** Makes the list of what has to ring, from the session it is about and its clock. */
  rings?: (session: () => FocusSession, now: () => Date) => RingList;
}

const sessions: FocusSession[] = [];

// A started timer holds an interval, and the test run would never end.
afterEach(() => sessions.splice(0).forEach((session) => session.close()));

/** A session that is not opened yet, and what the app around it was told. */
export function makeSession(options: SessionOptions = {}) {
  let now = NOON.getTime();
  const clock = { advance: (seconds: number) => (now += seconds * 1000) };
  const notices: string[] = [];
  const handoffs: number[] = [];
  // What the plugin around the session answers; a test changes it to play an update, or another answer.
  const plugin = {
    version: '0.4.0',
    consent: options.consent ?? NO_TIDY_CONSENT,
    hours: { from: '08:00', until: '17:30' },
    startMinutes: USUAL_START_MINUTES,
    keepGoingMinutes: null as number | null,
    isConnected: options.outside !== undefined,
    savedLook: null as Look | null,
    heapWay: DEFAULT_SETTINGS.heapWay,
    calendars: async () => ({ outside: options.outside ?? { appointments: [], allDay: [] }, unread: 0 }),
  };
  const store = options.store ?? new MemoryStore({ progress: OPENED_TODAY, ...options });
  const rings = options.rings?.(() => session, () => new Date(now));
  const session: FocusSession = new FocusSession(
    store,
    {
      now: () => new Date(now),
      notify: (title) => notices.push(title),
      openTask: () => undefined,
      openNote: () => undefined,
      draft: options.draft ?? new Draft('', () => undefined),
      heap: options.heap ?? new Draft('', () => undefined),
      heapWay: () => plugin.heapWay,
      saveHeapWay: (way) => {
        plugin.heapWay = way;
      },
      saveLook: (look) => {
        plugin.savedLook = look;
      },
      assistant: () => options.assistant ?? null,
      timerStarted: options.timerStarted ?? ((seconds) => handoffs.push(seconds)),
      outside: () => plugin.calendars(),
      calendarConnected: () => plugin.isConnected,
      connectCalendar: () => {
        plugin.isConnected = true;
      },
      planHours: () => plugin.hours,
      startMinutes: () => plugin.startMinutes,
      keepGoingMinutes: () => plugin.keepGoingMinutes,
      version: () => plugin.version,
      tidyConsent: () => plugin.consent,
      saveTidyConsent: (consent) => {
        plugin.consent = consent;
      },
      ...(options.surroundings && { surroundings: () => options.surroundings as Surroundings }),
      ...(rings && { rings }),
    },
    { ...DEFAULT_SETTINGS.look, layout: options.layout ?? DEFAULT_SETTINGS.look.layout },
  );
  sessions.push(session);
  return { session, store, clock, notices, handoffs, plugin };
}

export async function openSession(options: SessionOptions = {}) {
  const made = makeSession(options);
  await made.session.open();
  return made;
}

/** A session on the win screen of its first card. */
export async function onWinScreen(options: SessionOptions) {
  const opened = await openSession(options);
  opened.session.start();
  await opened.session.didIt();
  return opened;
}

/** Lets everything that was set going finish: saving, paying, the next screen. */
export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

export const runIds = (session: FocusSession) => session.getState().run.map((card) => card.task.id);

/** A task as its note has it. */
export async function noteOf(store: MemoryStore, id: string): Promise<Task> {
  const task = (await store.loadTasks()).find((candidate) => candidate.id === id);
  if (!task) throw new Error(`There is no note called ${id}.`);
  return task;
}

/** Changes a task the way the pencil does as it closes. */
export async function edit(session: FocusSession, task: Task, changes: Partial<TaskEdit>): Promise<void> {
  const isSaved = await session.edit(task, { ...fieldsOf(task), ...changes }, task);
  session.showTyped();
  if (isSaved) session.sayEdited(task.id);
}

/** Changes a note the way the person does in Obsidian, behind the session's back. */
export const writeInNote = (store: MemoryStore, id: string, changes: Partial<Task>) =>
  store.changeTask(id, (task) => ({ ...task, ...changes }));

/** Renames a note the way Obsidian does, which follows the links in the plan. */
export async function renameNote(store: MemoryStore, from: string, to: string) {
  const task = await noteOf(store, from);
  await store.trashTask(from);
  await store.createTask({ title: to }, TODAY);
  await writeInNote(store, to, { ...task, id: to });
  await store.changeBlocks(TODAY, TODAY, (blocks) => blocks.map((block) => (block.taskId === from ? { ...block, taskId: to } : block)));
}

/** What the log says, without the times. */
export const logged = (store: MemoryStore) => store.log.map(({ line }) => line.slice('12:00 '.length));
