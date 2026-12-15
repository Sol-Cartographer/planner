import type { AiProvider } from '../ai/provider.ts';
import { smallerStep, sortThoughts } from '../ai/assistant.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { parseDay, toDay } from '../core/dates.ts';
import { isDreaded, rankTasks } from '../core/rank.ts';
import { applyReward, openDay, payComeback, rewardForFinish, rewardForStart, setEnergy } from '../core/rewards.ts';
import { RUN_SIZE, buildRun, toCard } from '../core/run.ts';
import { respondToStuck } from '../core/stuck.ts';
import {
  cleanMinutes,
  deferTask,
  finishTask,
  putAway,
  rateExpected,
  rateFelt,
  receiveWaiting,
  startTask,
} from '../core/tasks.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress, Reward, RunCard, StuckReason, Task, TaskDraft } from '../core/types.ts';
import type { Look } from '../settings.ts';
import type { Store } from '../store/store.ts';

export type Mode = 'calm' | 'full';
/** Where the current card is in its small life: waiting, being worked on, or just won. */
export type Phase = 'card' | 'running' | 'won';
export type Sheet = 'stuck' | 'capture' | 'look' | 'edit';

export interface Timer {
  total: number;
  left: number;
}

export interface SessionState {
  ready: boolean;
  today: Day;
  mode: Mode;
  phase: Phase;
  sheet: Sheet | null;
  look: Look;
  tasks: Task[];
  tray: string[];
  appointments: Appointment[];
  progress: Progress;
  /** Today's cards. Fixed once built, so the count on screen does not shift under the user. */
  run: RunCard[];
  /** Index of the card on screen; equal to `run.length` when the run is complete. */
  position: number;
  timer: Timer | null;
  /** The short line above the title. */
  status: string;
  /** What the last win paid, shown on the win screen. */
  reward: Reward | null;
  /** True while the assistant is turning the tray into tasks. */
  sorting: boolean;
  /** A problem worth telling the user about, in plain words. */
  problem: string | null;
  /** True while the status line still announces a "Not today" that can be taken back, and the run is as that left it. */
  canUndo: boolean;
}

/** What the edit sheet hands back. Blank text keeps what was there. */
export interface TaskEdit {
  title: string;
  step: string;
  /** `YYYY-MM-DD`, or blank for no due date. */
  due: string;
  minutes: number;
}

/** What the session needs from the app it runs inside (Obsidian, or the browser preview). */
export interface Host {
  now(): Date;
  notify(title: string, body: string): void;
  openTask(id: string): void;
  /** Opens any note by its vault path, used for the note a task was sent from. */
  openNote(path: string): void;
  saveLook(look: Look): void;
  /** The configured language model, or null when the user has not set one up. */
  assistant(): AiProvider | null;
}

type Listener = () => void;

const TICK_MS = 1000;

/** A timer found to have ended longer ago than this was abandoned, not finished. */
const STALE_TIMER_MS = 10 * 60 * 1000;

const STATUS = {
  first: 'One small beginning',
  returning: 'Welcome back',
  next: 'Next up',
  another: 'Another one',
  smaller: 'Made smaller',
  firstCard: 'Your first card',
  onlyOne: 'Nothing else is waiting',
  putAway: 'Back tomorrow',
  savedToday: 'Saved. It is in today’s run.',
  finished: 'Finished. That one is done.',
  kept: 'Kept for later',
  edited: 'Card changed',
} as const;

/**
 * Everything the screens do, in one place.
 *
 * The components only read `state` and call these methods; the rules
 * themselves live in `core/`. Nothing here touches the DOM, so the whole flow
 * can be exercised in tests with a `MemoryStore`.
 */
export class FocusSession {
  private state: SessionState;
  private readonly listeners = new Set<Listener>();
  private interval: ReturnType<typeof setInterval> | null = null;
  private timerEndsAt = 0;
  /** The reward for the start in progress; paid when the timer ends, never at the press of Start. */
  private pendingStartReward: Reward | null = null;
  /** Tasks the user passed over with "Another" this session, so they are not offered straight back. */
  private readonly passedOver = new Set<string>();
  private cardShownAt = 0;
  /** The run and task as they were before the last "Not today", kept for as long as Undo is offered. */
  private undoable: { run: RunCard[]; position: number; task: Task } | null = null;
  private readonly store: Store;
  private readonly host: Host;

  constructor(store: Store, host: Host, look: Look) {
    this.store = store;
    this.host = host;
    this.state = {
      ready: false,
      today: toDay(host.now()),
      mode: 'calm',
      phase: 'card',
      sheet: null,
      look,
      tasks: [],
      tray: [],
      appointments: [],
      progress: DEFAULT_PROGRESS,
      run: [],
      position: 0,
      timer: null,
      status: STATUS.first,
      reward: null,
      sorting: false,
      problem: null,
      canUndo: false,
    };
  }

  // --- Reading -------------------------------------------------------------

  getState = (): SessionState => this.state;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The card on screen, or null when the run is complete or there is nothing to do. */
  get card(): RunCard | null {
    return this.state.run[this.state.position] ?? null;
  }

  /** Whether "Another" has a different card to show. A key that would change nothing is not drawn. */
  get canSwitch(): boolean {
    if (!this.card) return false;
    const isLast = this.state.position === this.state.run.length - 1;
    return !isLast || this.freshTask() !== undefined;
  }

  /** The current time, from the host, so screens and tests agree on what "now" is. */
  now(): Date {
    return this.host.now();
  }

  /** Whether a language model is set up. Without one, sorting the tray makes each thought a task as written. */
  get assisted(): boolean {
    return this.host.assistant() !== null;
  }

  // --- Opening and closing ---------------------------------------------------

  /**
   * Loads everything and builds today's run. Safe to call again to pick up changes made in the vault,
   * except while a timer is running: rebuilding the run then would pull the card out from under the user.
   */
  async open(): Promise<void> {
    if (this.state.phase === 'running') return;
    const today = toDay(this.host.now());
    const [tasks, tray, appointments, saved] = await Promise.all([
      this.store.loadTasks(),
      this.store.loadTray(),
      this.store.loadAppointments(today),
      this.store.loadProgress(),
    ]);
    const { progress, returning } = openDay(saved, today);
    await this.store.saveProgress(progress);

    this.set({
      ready: true,
      today,
      tasks,
      tray,
      appointments,
      progress,
      run: buildRun(tasks, progress.energy, today),
      position: 0,
      phase: 'card',
      status: returning ? STATUS.returning : STATUS.first,
    });
    this.cardShownAt = this.host.now().getTime();
    void this.log(`opened · layout ${this.state.look.layout}`);
    // Thoughts added from outside (a Shortcut, a hand-edited note) become tasks without being asked.
    if (tray.length > 0) await this.sortTray();
  }

  /** Starts a fresh day when the date has changed since the run was built, for an app left open overnight. */
  async rollOver(): Promise<void> {
    if (this.state.ready && toDay(this.host.now()) !== this.state.today) await this.open();
  }

  /** Reads the tray again, after a thought was added to it from outside this view. */
  async refreshTray(): Promise<void> {
    this.set({ tray: await this.store.loadTray() });
  }

  /** Stops the timer. Call when the view is closed. */
  close(): void {
    this.stopTimer();
    this.listeners.clear();
  }

  // --- Mode, look and energy -----------------------------------------------

  setMode(mode: Mode): void {
    this.set({ mode, sheet: null });
  }

  setLook(look: Look): void {
    this.set({ look });
    this.host.saveLook(look);
  }

  async setEnergy(energy: Energy): Promise<void> {
    const progress = setEnergy(this.state.progress, energy, this.state.today);
    await this.store.saveProgress(progress);
    // A run in progress keeps its timer; only a waiting run is rebuilt to the new size.
    if (this.state.phase === 'card') {
      this.passedOver.clear();
      this.set({ progress, run: buildRun(this.state.tasks, energy, this.state.today), position: 0 });
    } else {
      this.set({ progress });
    }
  }

  // --- The card --------------------------------------------------------------

  /** Starts the card's timer. The wait since the card appeared is logged, to compare layouts. */
  start(): void {
    const card = this.card;
    if (!card) return;

    const task = this.latest(card.task);
    this.pendingStartReward = rewardForStart(task, this.state.today);
    const waited = Math.round((this.host.now().getTime() - this.cardShownAt) / 1000);
    void this.log(`started “${task.title}” after ${waited}s · layout ${this.state.look.layout}`);
    void this.saveTask(startTask(task, this.state.today));

    this.timerEndsAt = this.host.now().getTime() + card.seconds * 1000;
    this.set({ phase: 'running', sheet: null, timer: { total: card.seconds, left: card.seconds } });
    this.stopTimer();
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  /** Advances the countdown from the wall clock, so a sleeping tab or phone cannot stretch it. */
  tick(): void {
    const timer = this.state.timer;
    if (!timer) return;
    const now = this.host.now().getTime();
    const left = Math.max(0, Math.ceil((this.timerEndsAt - now) / 1000));
    if (left === 0 && now - this.timerEndsAt > STALE_TIMER_MS) {
      // The laptop slept or the user walked away. An elapsed timer proves nothing, so nothing is celebrated.
      this.stopTimer();
      this.pendingStartReward = null;
      this.set({ phase: 'card', timer: null, status: STATUS.returning });
    } else if (left === 0) {
      const title = this.card?.task.title ?? 'Focus';
      this.host.notify('Time is up', `${title}. Stopping here counts.`);
      void this.win('ran to zero');
    } else if (left !== timer.left) {
      this.set({ timer: { ...timer, left } });
    }
  }

  /** "I did it": the step is done. Whether the whole task is finished is asked on the win screen. */
  didIt(): Promise<void> {
    return this.win('did the step');
  }

  /** Pays for the start and shows the win screen. Stopping at zero is as much a win as stopping early. */
  private async win(how: string): Promise<void> {
    this.stopTimer();
    const forStart = this.pendingStartReward;
    this.pendingStartReward = null;

    // `payComeback` adds its own reward to the progress it returns; only the start reward is applied here.
    const afterStart = forStart ? applyReward(this.state.progress, forStart) : this.state.progress;
    const comeback = payComeback(afterStart);
    const progress = comeback.progress;
    const reward = forStart && comeback.reward ? combine(forStart, comeback.reward) : (forStart ?? comeback.reward);

    await this.store.saveProgress(progress);
    void this.log(`${how} · “${this.card?.task.title ?? ''}”`);
    this.set({ phase: 'won', timer: null, progress, reward });
  }

  /** From the win screen: the whole task is finished. */
  async finish(felt: number | null, pickUp: string): Promise<void> {
    const card = this.card;
    if (!card) return;
    let task = finishTask(this.latest(card.task), this.state.today);
    if (felt !== null) task = rateFelt(task, felt);
    task = { ...task, pickUp: pickUp.trim() || task.pickUp };

    const progress = applyReward(this.state.progress, rewardForFinish(card.task));
    await Promise.all([this.saveTask(task), this.store.saveProgress(progress)]);
    void this.log(`finished “${task.title}”`);
    this.set({ progress });
    this.advance(STATUS.finished);
  }

  /** From the win screen: more to do another time. Saves where to pick it up. */
  async keep(felt: number | null, pickUp: string): Promise<void> {
    const card = this.card;
    if (!card) return;
    let task = this.latest(card.task);
    if (felt !== null) task = rateFelt(task, felt);
    await this.saveTask({ ...task, pickUp: pickUp.trim() || task.pickUp });
    this.advance(STATUS.kept);
  }

  /** The task was finished some other way; no timer needed. It still earns the finishing reward. */
  async alreadyDone(): Promise<void> {
    const card = this.card;
    if (!card) return;
    this.stopTimer();
    this.pendingStartReward = null;
    const task = finishTask(this.latest(card.task), this.state.today);
    const progress = applyReward(this.state.progress, rewardForFinish(card.task));
    await Promise.all([this.saveTask(task), this.store.saveProgress(progress)]);
    void this.log(`finished “${task.title}” (already done)`);
    this.set({ progress, timer: null });
    this.advance(STATUS.finished);
  }

  /**
   * Puts the task away until tomorrow and takes its card out of today's run. This is the one
   * explicit "not now", so it is what counts towards treating a task as dreaded. It can be undone.
   */
  async notToday(): Promise<void> {
    const card = this.card;
    if (!card) return;
    this.stopTimer();
    this.pendingStartReward = null;
    const before = this.latest(card.task);
    const asItWas = { run: this.state.run, position: this.state.position, task: before };
    await this.saveTask(putAway(deferTask(before, this.state.today), this.state.today));
    this.cardShownAt = this.host.now().getTime();
    this.undoable = asItWas;
    this.set({
      run: this.state.run.filter((c) => c.task.id !== card.task.id),
      phase: 'card',
      timer: null,
      sheet: null,
      status: STATUS.putAway,
      canUndo: true,
    });
  }

  /** Takes back the last "Not today": the task and the run return to how they were. */
  async undoNotToday(): Promise<void> {
    const undoable = this.undoable;
    if (!undoable) return;
    this.undoable = null;
    await this.saveTask(undoable.task);
    this.set({ run: undoable.run, position: undoable.position, phase: 'card', status: STATUS.next, canUndo: false });
  }

  /**
   * Changes the card's task from the edit sheet. Blank text leaves that field as it was. The card is
   * drawn again from the task as saved, so a step that "I'm stuck" had made smaller gives way to the
   * one just confirmed, and the status line says the card changed instead of still saying "Made smaller".
   */
  async edit(changes: TaskEdit): Promise<void> {
    const card = this.card;
    if (!card) return;
    const before = this.latest(card.task);
    const task: Task = {
      ...before,
      title: changes.title.trim() || before.title,
      step: changes.step.trim() || before.step,
      due: changes.due.trim() === '' ? null : (parseDay(changes.due) ?? before.due),
      minutes: cleanMinutes(changes.minutes),
    };
    await this.saveTask(task);
    this.replaceCard(toCard(task, card.role));
    this.set({ sheet: null, status: STATUS.edited });
  }

  /** Opens the note a task was sent from. */
  openSource(task: Task): void {
    if (task.source !== null) this.host.openNote(task.source);
  }

  /** Records how bad a dreaded task is expected to feel, before starting it. */
  async expect(value: number): Promise<void> {
    const card = this.card;
    if (!card) return;
    const task = rateExpected(this.latest(card.task), value);
    await this.saveTask(task);
    this.replaceCard({ ...card, task });
  }

  /**
   * Shows a different card. A task from outside the run takes this card's place; failing that, this
   * card moves behind the ones still to come. With nothing to switch to, the press changes nothing.
   */
  async another(): Promise<void> {
    const card = this.card;
    if (!card) return;

    if (!this.canSwitch) {
      this.set({ sheet: null, status: STATUS.onlyOne });
      return;
    }

    // Switching is not counted against the task: it can mean a missing document, no privacy or no time.
    const { run, position } = this.state;
    const fresh = this.freshTask();
    this.stopTimer();
    this.pendingStartReward = null;
    this.passedOver.add(card.task.id);

    // Cards before `position` are finished or kept, and are never brought back.
    const reordered = fresh
      ? run.map((c, index) => (index === position ? toCard(fresh, card.role) : c))
      : [...run.slice(0, position), ...run.slice(position + 1), card];
    this.cardShownAt = this.host.now().getTime();
    this.set({ run: reordered, phase: 'card', timer: null, sheet: null, status: STATUS.another });
  }

  /** The best task outside the run that has not been passed over this session: what "Another" brings in. */
  private freshTask(): Task | undefined {
    const inRun = new Set(this.state.run.map((c) => c.task.id));
    return rankTasks(this.state.tasks, this.state.today).find((task) => !inRun.has(task.id) && !this.passedOver.has(task.id));
  }

  /** Adds one more card after the run is complete, for a day that has more in it. */
  oneMore(): void {
    const inRun = new Set(this.state.run.map((c) => c.task.id));
    const next = rankTasks(this.state.tasks, this.state.today).find((task) => !inRun.has(task.id));
    if (!next) return;
    this.cardShownAt = this.host.now().getTime();
    this.set({ run: [...this.state.run, toCard(next, 'bonus')], phase: 'card', status: STATUS.next });
  }

  /** Adds a put-away task to the end of today's run, because the user asked for it by name. */
  async bringToday(task: Task): Promise<void> {
    if (this.state.run.some((c) => c.task.id === task.id)) return;
    const current = { ...this.latest(task), reviewOn: null };
    await this.saveTask(current);
    this.set({ run: [...this.state.run, toCard(current, 'bonus')] });
  }

  /**
   * Brings a card of the run that is still to come onto the screen, as a list of today's cards offers.
   * The chosen card changes places, not the count: it moves up to the current position and the cards
   * it passed stay ahead of it in their order, so none of them is taken for done. Cards already dealt
   * with, before the current position, cannot be chosen.
   */
  show(chosen: number): void {
    const { run, position } = this.state;
    const card = run[chosen];
    if (!card || chosen < position) return;
    this.stopTimer();
    this.pendingStartReward = null;
    this.cardShownAt = this.host.now().getTime();
    const reordered = [...run.slice(0, position), card, ...run.slice(position, chosen), ...run.slice(chosen + 1)];
    this.set({ run: reordered, phase: 'card', timer: null, mode: 'calm', sheet: null, status: STATUS.next });
  }

  openTask(id: string): void {
    this.host.openTask(id);
  }

  // --- Sheets ----------------------------------------------------------------

  openSheet(sheet: Sheet): void {
    this.set({ sheet, problem: null });
  }

  /**
   * What a key that stays on screen beside its own panel does: it opens the panel, and pressed again
   * it closes it. So the key always does something, and nothing was lost, since closing keeps a draft.
   */
  toggleSheet(sheet: Sheet): void {
    if (this.state.sheet === sheet) this.closeSheet();
    else this.openSheet(sheet);
  }

  closeSheet(): void {
    this.set({ sheet: null });
  }

  /** Answers "What is in the way?" by making the card smaller. Uses the assistant when one is set up. */
  async stuck(reason: StuckReason): Promise<void> {
    const card = this.card;
    if (!card) return;
    this.stopTimer();
    this.pendingStartReward = null;

    const response = respondToStuck(reason);
    let step = response.step;
    const assistant = this.host.assistant();
    if (assistant) {
      // The built-in answer is always good enough, so a failed request is not worth interrupting for.
      step = await smallerStep(assistant, card.task, reason).catch(() => response.step);
    }

    let task = this.latest(card.task);
    if (response.flagDread && !task.flaggedDread) {
      task = { ...task, flaggedDread: true };
      await this.saveTask(task);
    }
    this.replaceCard({ ...card, task, step, seconds: response.seconds, dreaded: isDreaded(task) });
    this.set({ phase: 'card', timer: null, sheet: null, status: STATUS.smaller });
    if (response.energy) await this.setEnergyQuietly(response.energy);
  }

  /**
   * Catches a thought, which always becomes a task: one rule, true the first time and every time
   * after. The card on screen does not move. The new task joins today's run when there is room and
   * is put away otherwise, and the status line says which. `source` is the note it was sent from.
   */
  async capture(thought: string, source: string | null = null): Promise<void> {
    const text = thought.trim();
    if (text === '') {
      this.closeSheet();
      return;
    }
    const wasEmpty = this.state.run.length === 0;
    const created = await this.createTasks([text], source);
    this.set({ tasks: [...this.state.tasks, ...created], sheet: null });
    this.topUpRun();

    if (wasEmpty) this.cardShownAt = this.host.now().getTime();
    const inRun = this.state.run.some((card) => created.some((task) => task.id === card.task.id));
    // An emptied run is rebuilt from everything available, so the card that appears can be an older task and not this thought.
    const becameTheCard = wasEmpty && created.some((task) => task.id === this.card?.task.id);
    const status = becameTheCard ? STATUS.firstCard : inRun ? STATUS.savedToday : `Saved. ${this.putAwayCount()} put away.`;
    this.set({ status });
  }

  /**
   * Makes tasks from thoughts. The assistant, when one is set up, gives each a first step and an
   * estimate; if it fails, or there is none, each thought becomes a task as written.
   */
  private async createTasks(thoughts: string[], source: string | null): Promise<Task[]> {
    const assistant = this.host.assistant();
    const sorted = assistant ? await sortThoughts(assistant, thoughts, this.state.today).catch(() => []) : [];
    const drafts: TaskDraft[] = sorted.length > 0 ? sorted : thoughts.map((title) => ({ title }));
    const created: Task[] = [];
    for (const draft of drafts) created.push(await this.store.createTask({ ...draft, source }, this.state.today));
    return created;
  }

  /** Open tasks that are not on a card today and are not waiting on someone. */
  private putAwayCount(): number {
    const inRun = new Set(this.state.run.map((card) => card.task.id));
    return this.state.tasks.filter((task) => task.done === null && task.waitingOn === null && !inRun.has(task.id)).length;
  }

  // --- The tray and waiting ---------------------------------------------------

  /** Turns one thought into a task as it stands, with no assistant involved. */
  async makeTask(thought: string): Promise<void> {
    const task = await this.store.createTask({ title: thought }, this.state.today);
    await this.store.removeFromTray(thought);
    this.set({ tasks: [...this.state.tasks, task], tray: without(this.state.tray, thought) });
    this.topUpRun();
  }

  async dropThought(thought: string): Promise<void> {
    await this.store.removeFromTray(thought);
    this.set({ tray: without(this.state.tray, thought) });
  }

  /**
   * Turns the whole tray into tasks. With an assistant each gets a first step, an estimate and any
   * date it mentions; without one, each thought becomes a task as written.
   */
  async sortTray(): Promise<void> {
    const assistant = this.host.assistant();
    const thoughts = this.state.tray;
    if (thoughts.length === 0 || this.state.sorting) return;

    this.set({ sorting: true, problem: null });
    try {
      const drafts: TaskDraft[] = assistant
        ? await sortThoughts(assistant, thoughts, this.state.today)
        : thoughts.map((title) => ({ title }));
      const created: Task[] = [];
      for (const draft of drafts) created.push(await this.store.createTask(draft, this.state.today));
      // Only clear the tray once tasks exist, so a failed request never loses a thought.
      if (created.length > 0) for (const thought of thoughts) await this.store.removeFromTray(thought);
      this.set({
        tasks: [...this.state.tasks, ...created],
        tray: created.length > 0 ? this.state.tray.filter((t) => !thoughts.includes(t)) : this.state.tray,
      });
      this.topUpRun();
    } catch (error) {
      this.set({ problem: error instanceof Error ? error.message : 'Sorting did not work this time.' });
    } finally {
      this.set({ sorting: false });
    }
  }

  /** Adds an appointment for today. Returns false when the time is not a time of day. */
  async addAppointment(time: string, title: string): Promise<boolean> {
    const minutes = minuteOfDay(time);
    if (minutes === null || title.trim() === '') return false;
    const padded = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const appointment = { day: this.state.today, time: padded, title: title.trim() };
    await this.store.addAppointment(appointment);
    this.set({ appointments: [...this.state.appointments, appointment] });
    return true;
  }

  /** What the user was waiting on has arrived, so the task becomes active again. */
  async gotIt(task: Task): Promise<void> {
    await this.saveTask(receiveWaiting(task));
    this.topUpRun();
  }

  // --- Internals -------------------------------------------------------------

  /**
   * The one way the state changes. It is also where Undo is withdrawn, so no action has to remember
   * to do it. Undo stands beside the status line that announced its "Not today", so it goes when
   * anything puts a new status there, or when the timer starts and the line reads "Just this step".
   * It also puts the run and the task back exactly as they were, so it goes as soon as the run or any
   * task changes: taking back an older picture would undo whatever was done since.
   */
  private set(patch: Partial<SessionState>): void {
    const replacesStatus = patch.status !== undefined || patch.phase === 'running';
    const changesWhatUndoRestores = patch.run !== undefined || patch.tasks !== undefined;
    const withdrawsUndo = (replacesStatus || changesWhatUndoRestores) && patch.canUndo !== true;
    if (withdrawsUndo) this.undoable = null;
    this.state = { ...this.state, ...patch, ...(withdrawsUndo && { canUndo: false }) };
    for (const listener of this.listeners) listener();
  }

  private stopTimer(): void {
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
  }

  /** The newest copy of a task; a card holds the copy from when the run was built. */
  private latest(task: Task): Task {
    return this.state.tasks.find((t) => t.id === task.id) ?? task;
  }

  private async saveTask(task: Task): Promise<void> {
    this.set({ tasks: this.state.tasks.map((t) => (t.id === task.id ? task : t)) });
    await this.store.saveTask(task);
  }

  private replaceCard(card: RunCard): void {
    const run = this.state.run.map((c, index) => (index === this.state.position ? card : c));
    this.set({ run });
  }

  /** Moves to the next card after a win. Past the last card the run is complete. */
  private advance(status: string): void {
    this.cardShownAt = this.host.now().getTime();
    this.set({ position: this.state.position + 1, phase: 'card', reward: null, status });
  }

  /**
   * Brings the run up to the size today's energy allows, when tasks appear after it was built.
   * Cards already in the run keep their place, so nothing on screen moves.
   */
  private topUpRun(): void {
    const { tasks, today, progress } = this.state;
    if (this.state.run.length === 0) {
      this.set({ run: buildRun(tasks, progress.energy, today), position: 0 });
      return;
    }
    const inRun = new Set(this.state.run.map((c) => c.task.id));
    const room = RUN_SIZE[progress.energy] - this.state.run.length;
    const extra = rankTasks(tasks, today).filter((task) => !inRun.has(task.id)).slice(0, Math.max(0, room));
    if (extra.length > 0) this.set({ run: [...this.state.run, ...extra.map((task) => toCard(task, 'bonus'))] });
  }

  /** Lowers the energy setting without rebuilding the run, used when the user says they have none. */
  private async setEnergyQuietly(energy: Energy): Promise<void> {
    const progress = setEnergy(this.state.progress, energy, this.state.today);
    await this.store.saveProgress(progress);
    this.set({ progress });
  }

  private log(line: string): Promise<void> {
    const now = this.host.now();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return this.store.appendLog(this.state.today, `${time} ${line}`);
  }
}

function combine(a: Reward, b: Reward): Reward {
  return { timber: a.timber + b.timber, stone: a.stone + b.stone, reason: `${a.reason} · ${b.reason}` };
}

function without(list: string[], item: string): string[] {
  const index = list.indexOf(item);
  return index === -1 ? list : [...list.slice(0, index), ...list.slice(index + 1)];
}
