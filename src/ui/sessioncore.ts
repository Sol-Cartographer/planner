/** The state of a session, the notes behind it, and the one way to change either. */

import { minuteAt } from '../core/dates.ts';
import { timeOf } from '../core/dayplan.ts';
import { plainLogLine } from '../core/logline.ts';
import { toppedUp, withNewest, withTask, withoutCard, withoutIdleCards } from '../core/run.ts';
import { sameTask } from '../core/tasks.ts';
import type { Progress, RunCard, Task } from '../core/types.ts';
import type { Look } from '../settings.ts';
import { CannotChange } from '../store/store.ts';
import type { Store } from '../store/store.ts';
import { DayActions } from './dayactions.ts';
import { MiniActions } from './miniactions.ts';
import { NextNote } from './nextnote.ts';
import { STATUS, unopened } from './sessionstate.ts';
import type { Host, SessionState } from './sessionstate.ts';
import { TaskNames } from './tasknames.ts';

const CANNOT_SAVE = 'That could not be saved just now. Nothing was changed.';
const CANNOT_CHANGE = 'Focus cannot change the properties of that note as they are written. Open it and give each one a line of its own.';
/** The same where a note cannot be opened. */
const CANNOT_EDIT = 'That task was written outside Focus, in a way Focus cannot edit. Nothing was changed.';
const SAVE_PROBLEMS: ReadonlyArray<string | null> = [CANNOT_SAVE, CANNOT_CHANGE, CANNOT_EDIT];

/** What a sheet is about goes when the sheet does. */
const ABOUT_NOTHING = { subject: null, blockOpen: null, gap: null, showDark: null };

/** A task right before a change and right after it, as its note had it. */
export interface Changed {
  before: Task;
  after: Task;
}

/** Something that was taken away and can be put back. */
export interface TakenAway {
  /** What went, in words. */
  line: string;
  /** False when it could not be put back just now. */
  putBack: () => Promise<boolean>;
  /** Whether the line is still true, so that putting back would still be right. */
  stands: (state: SessionState) => boolean;
}

/** What the day's and the mini tasks' actions share with the session they belong to. */
export interface Inner {
  store: Store;
  host: Host;
  getState(): SessionState;
  set(patch: Partial<SessionState>): void;
  setUntold(patch: Partial<SessionState>): void;
  changeTask(id: string, change: (task: Task) => Task, isTyping?: boolean): Promise<Changed | null>;
  save<T>(saving: Promise<T>): Promise<T | undefined>;
  offerUndo(taken: TakenAway): void;
  log(line: string): void;
}

export abstract class SessionCore {
  readonly day: DayActions;
  readonly minis: MiniActions;
  protected readonly store: Store;
  protected readonly host: Host;
  protected state: SessionState;
  protected readonly listeners = new Set<() => void>();
  /** When the card on screen appeared, so the log can say how long Start took. */
  protected cardShownAt: number;
  /** For each note with changes on their way: what it will say once they are answered. */
  private readonly notes = new Map<string, Promise<Task | null | undefined>>();
  /** The tasks whose card has a press that is still being saved. */
  private readonly pressed = new Set<string>();
  protected readonly names = new TaskNames();
  private taken: TakenAway | null = null;
  private readonly nextNote: NextNote;

  constructor(store: Store, host: Host, look: Look) {
    this.store = store;
    this.host = host;
    this.nextNote = new NextNote(store);
    this.state = unopened(look, host.now());
    this.cardShownAt = host.now().getTime();
    const inner: Inner = {
      store,
      host,
      getState: this.getState,
      set: (patch) => this.set(patch),
      setUntold: (patch) => this.setUntold(patch),
      changeTask: (id, change, isTyping) => this.changeTask(id, change, isTyping),
      save: (saving) => this.save(saving),
      offerUndo: (taken) => this.offerUndo(taken),
      log: (line) => this.log(line),
    };
    this.day = new DayActions(inner);
    this.minis = new MiniActions(inner);
  }

  getState = (): SessionState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The card on screen, or null when the run is complete or there is nothing to do. */
  get card(): RunCard | null {
    return this.state.run[this.state.position] ?? null;
  }

  /** What tells this task from any other for as long as Focus is open, whatever its note is called by then. */
  keyOf(id: string): number {
    return this.names.numberOf(id);
  }

  /** Only there can a note be opened, so only there do the screens offer it. */
  get isInObsidian(): boolean {
    return this.host.openNote !== undefined;
  }

  /** Puts back what was last taken away. When that cannot be done just now, it is still offered. */
  async undo(): Promise<void> {
    const { taken } = this;
    if (!taken) return;
    this.set({ undoLine: null });
    if (!(await taken.putBack())) this.offerUndo(taken);
  }

  /** Gives up the timer on the card, and the reward for its start with it. */
  protected abstract abandonTimer(): Promise<void>;

  /** The one way the state changes, so that no action has to remember what hangs on it. */
  protected set(patch: Partial<SessionState>): void {
    const was = this.state;
    const next: SessionState = { ...was, ...(patch.sheet !== undefined && ABOUT_NOTHING), ...patch };

    // What was saved while it was typed is on its card from the moment that its sheet goes.
    if (patch.sheet !== undefined) next.run = withNewest(next.run, next.tasks);

    // The Undo of "Not today" and the word "Tidied" stand until the person does something else.
    const movesOn = patch.status !== undefined || patch.phase === 'running' || patch.run !== undefined || patch.tasks !== undefined;
    next.canUndo = patch.canUndo ?? (was.canUndo && !movesOn);
    next.tidied = patch.tidied ?? (was.tidied && !movesOn);

    const isAnotherScreen = next.mode !== was.mode;
    const hasStarted = next.phase === 'running' && was.phase !== 'running';
    if (isAnotherScreen) next.dayLine = '';
    if (isAnotherScreen || hasStarted || (this.taken && !this.taken.stands(next))) next.undoLine = null;
    if (next.undoLine === null) this.taken = null;

    // “Kept. Back to” is said over one step, and leads back to no other.
    const isAnotherStep = next.run[next.position]?.step !== this.card?.step;
    if (hasStarted || next.phase !== 'running' || isAnotherStep) next.thoughtsKept = 0;

    // No card leaves while one is being worked, so those finished or put away in their notes meanwhile leave now.
    const isBackAtRest = next.phase === 'card' && was.phase !== 'card';
    if (isBackAtRest) next.run = withoutIdleCards(next.run, next.position, next.today);
    const isAnotherCard = next.run[next.position]?.task.id !== this.card?.task.id;
    if (isBackAtRest || isAnotherCard) this.cardShownAt = this.host.now().getTime();

    this.state = next;
    for (const listener of this.listeners) listener();
    if (next.ready) this.nextNote.keepUp(next);
    this.host.rings?.keepUp();
  }

  /**
   * For what is saved while it is still being typed: no screen is told, and what hangs on it waits until the sheet is left.
   * Only what has to ring does not, because a phone can be put away with the sheet open.
   */
  private setUntold(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
    this.host.rings?.keepUp();
  }

  /** Draws what was saved while it was typed. */
  showTyped(): void {
    this.setQuietly({ run: withNewest(this.state.run, this.state.tasks) });
  }

  /** The person has done something else, so what was on offer until then goes. */
  moveOn(): void {
    this.set({ canUndo: false, tidied: false });
  }

  protected taskById(id: string): Task | null {
    return this.state.tasks.find((task) => task.id === id) ?? null;
  }

  /** What a note is called by now that had this name when somebody last looked. */
  protected nameNow(name: string): string {
    return this.state.tasks.find(({ id }) => this.keyOf(id) === this.keyOf(name))?.id ?? name;
  }

  /**
   * The one way a task changes: at once on the screen, and in its note, which is handed the change and
   * never a copy, so nothing written there is lost. Null when the action must stop there. While the person
   * `isTyping` the card keeps the task as it was.
   */
  protected async changeTask(name: string, change: (task: Task) => Task, isTyping = false): Promise<Changed | null> {
    const id = this.nameNow(name);
    const held = this.taskById(id);
    let before: Task | null = null;
    const saving = this.inTurn(id, () =>
      this.store.changeTask(id, (task) => {
        before = task;
        return change(task);
      }),
    );
    if (held && isTyping) this.setUntold({ tasks: this.withTask(change(held)).tasks });
    else if (held) this.set(this.withTask(change(held)));
    const after = await this.save(saving);
    if (before && after) return { before, after };
    // Its note may have got another name while this was on its way, and then the change belongs there.
    const now = this.nameNow(id);
    return now === id ? null : this.changeTask(now, change, isTyping);
  }

  /**
   * One change to a note at a time, in the order they were pressed. Only the last answer is shown, or a
   * second tick would vanish for a moment. One that fails leaves the note as the one before it did,
   * unless that has another name by now.
   */
  private async inTurn(id: string, ask: () => Promise<Task | null>): Promise<Task | null> {
    const before = this.notes.get(id) ?? Promise.resolve(this.taskById(id));
    const answer = before.then(ask);
    const said = answer.catch(() => (this.taskById(id) ? before : undefined));
    this.notes.set(id, said);
    const task = await said;
    if (this.notes.get(id) === said) {
      this.notes.delete(id);
      if (task !== undefined) this.showNote(id, task);
    }
    return answer;
  }

  /** Reads a task again. Rejects when its note cannot be read. */
  protected readNote(id: string): Promise<Task | null> {
    return this.inTurn(id, () => this.store.changeTask(id, (task) => task));
  }

  /** Waits for the store. When it fails the answer is undefined, and the screen says so until something is saved again. */
  protected async save<T>(saving: Promise<T>): Promise<T | undefined> {
    try {
      const answer = await saving;
      if (SAVE_PROBLEMS.includes(this.state.problem)) this.set({ problem: null });
      return answer;
    } catch (error) {
      const cannotEver = this.isInObsidian ? CANNOT_CHANGE : CANNOT_EDIT;
      this.set({ problem: error instanceof CannotChange ? cannotEver : CANNOT_SAVE });
      return undefined;
    }
  }

  /** Whether the last change could not be saved just now. A note that can never be changed does not count, because trying again would not help. */
  get couldNotSave(): boolean {
    return this.state.problem === CANNOT_SAVE;
  }

  /** Changes the island. It is shown only as its note has it, so nothing earned is ever shown and then taken back. */
  protected async changeProgress(change: (progress: Progress) => Progress): Promise<boolean> {
    const progress = await this.save(this.store.changeProgress(change));
    if (progress) this.set({ progress });
    return progress !== undefined;
  }

  /** One press on a card at a time: it stays on screen while it is being saved, and a second press would pay twice. */
  protected async withCard(action: (card: RunCard) => Promise<void>): Promise<void> {
    const { card } = this;
    if (!card || this.pressed.has(card.task.id)) return;
    this.pressed.add(card.task.id);
    try {
      await action(card);
    } finally {
      this.pressed.delete(card.task.id);
    }
  }

  /** Takes in new tasks. They join today's run while there is room, and the card on screen does not move. */
  protected takeIn(created: readonly Task[]): void {
    const { run, progress, today } = this.state;
    // The app may have told of a new note before the store had answered.
    const added = created.filter((task) => !this.taskById(task.id));
    for (const { id } of added) this.names.renumber(id);
    const tasks = [...this.state.tasks, ...added];
    this.set({ tasks, run: toppedUp(run, tasks, progress.energy, today) });
  }

  offerUndo(taken: TakenAway): void {
    this.taken = taken;
    this.set({ undoLine: taken.line });
  }

  /** Adds a line to the day's log, in plain words so that a title makes no backlink and no tag. */
  protected log(line: string): void {
    const time = timeOf(minuteAt(this.host.now()));
    void this.store.appendLog(this.state.today, plainLogLine(`${time} ${line}`)).catch(() => undefined);
  }

  /** For a note that is gone: its task goes too, with its card unless that was already dealt with. */
  protected forget(id: string): void {
    const { tasks, run, position, subject } = this.state;
    if (!this.taskById(id)) return;
    const left = withoutCard(run, position, id);
    const patch = { tasks: tasks.filter((task) => task.id !== id), run: left, ...(subject === id && { sheet: null }) };
    if (left.length === run.length) {
      this.setQuietly(patch);
    } else if (this.card?.task.id !== id) {
      this.set({ ...patch, status: STATUS.gone });
    } else {
      void this.abandonTimer();
      this.set({ ...patch, status: STATUS.gone, phase: 'card', timer: null, asked: null, reward: null });
    }
  }

  /** Puts what a note says in its place. When that is what the screen has already, nothing happens at all. */
  private showNote(id: string, task: Task | null): void {
    const held = this.taskById(id);
    if (task === null) this.forget(id);
    else if (held === null) this.takeIn([task]);
    else if (!sameTask(held, task)) this.setQuietly(this.withTask(task));
  }

  private withTask(task: Task): Pick<SessionState, 'tasks' | 'run'> {
    const { tasks, run } = this.state;
    return {
      tasks: tasks.map((other) => (other.id === task.id ? task : other)),
      run: run.map((card) => (card.task.id === task.id ? withTask(card, task) : card)),
    };
  }

  /** For a change that is not the person's doing, which must not take an Undo from under them. */
  private setQuietly(patch: Partial<SessionState>): void {
    this.set({ ...patch, canUndo: this.state.canUndo, tidied: this.state.tidied });
  }
}
