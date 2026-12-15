import type { AiProvider } from '../ai/provider.ts';
import { smallerStep, sortThoughts } from '../ai/assistant.ts';
import { toDay } from '../core/dates.ts';
import { isDreaded, rankTasks } from '../core/rank.ts';
import { applyReward, openDay, payComeback, rewardForFinish, rewardForStart, setEnergy } from '../core/rewards.ts';
import { buildRun, toCard } from '../core/run.ts';
import { respondToStuck } from '../core/stuck.ts';
import { deferTask, finishTask, rateExpected, rateFelt, receiveWaiting, startTask } from '../core/tasks.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress, Reward, RunCard, StuckReason, Task } from '../core/types.ts';
import type { Look } from '../settings.ts';
import type { Store } from '../store/store.ts';

export type Mode = 'calm' | 'full';
/** Where the current card is in its small life: waiting, being worked on, or just won. */
export type Phase = 'card' | 'running' | 'won';
export type Sheet = 'stuck' | 'capture' | 'look';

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
}

/** What the session needs from the app it runs inside (Obsidian, or the browser preview). */
export interface Host {
  now(): Date;
  notify(title: string, body: string): void;
  openTask(id: string): void;
  saveLook(look: Look): void;
  /** The configured language model, or null when the user has not set one up. */
  assistant(): AiProvider | null;
}

type Listener = () => void;

const TICK_MS = 1000;

const STATUS = {
  first: 'One small beginning',
  returning: 'Welcome back',
  next: 'Next up',
  another: 'Another one',
  smaller: 'Made smaller',
  caught: 'Caught. Sorted later.',
  finished: 'Finished. That one is done.',
  kept: 'Kept for later',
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

  // --- Opening and closing ---------------------------------------------------

  /** Loads everything and builds today's run. Safe to call again to pick up changes made in the vault. */
  async open(): Promise<void> {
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
    const left = Math.max(0, Math.ceil((this.timerEndsAt - this.host.now().getTime()) / 1000));
    if (left === 0) {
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

  /** Records how bad a dreaded task is expected to feel, before starting it. */
  async expect(value: number): Promise<void> {
    const card = this.card;
    if (!card) return;
    const task = rateExpected(this.latest(card.task), value);
    await this.saveTask(task);
    this.replaceCard({ ...card, task });
  }

  /** Swaps the card for a different task. Passing a task over twice marks it as dreaded. */
  async another(): Promise<void> {
    const card = this.card;
    if (!card) return;
    this.stopTimer();
    this.pendingStartReward = null;

    const deferred = deferTask(this.latest(card.task), this.state.today);
    await this.saveTask(deferred);
    this.passedOver.add(card.task.id);

    const inRun = new Set(this.state.run.map((c) => c.task.id));
    const fresh = rankTasks(this.state.tasks, this.state.today).find(
      (task) => !inRun.has(task.id) && !this.passedOver.has(task.id),
    );
    if (fresh) {
      this.replaceCard(toCard(fresh, card.role));
    } else if (this.state.run.length > 1) {
      this.set({ position: (this.state.position + 1) % this.state.run.length });
    }
    this.cardShownAt = this.host.now().getTime();
    this.set({ phase: 'card', timer: null, sheet: null, status: STATUS.another });
  }

  /** Adds one more card after the run is complete, for a day that has more in it. */
  oneMore(): void {
    const inRun = new Set(this.state.run.map((c) => c.task.id));
    const next = rankTasks(this.state.tasks, this.state.today).find((task) => !inRun.has(task.id));
    if (!next) return;
    this.cardShownAt = this.host.now().getTime();
    this.set({ run: [...this.state.run, toCard(next, 'bonus')], phase: 'card', status: STATUS.next });
  }

  /** Jumps to a card of the run, used by Full mode's Start keys. */
  show(position: number): void {
    if (position < 0 || position >= this.state.run.length) return;
    this.stopTimer();
    this.cardShownAt = this.host.now().getTime();
    this.set({ position, phase: 'card', timer: null, mode: 'calm', sheet: null, status: STATUS.next });
  }

  openTask(id: string): void {
    this.host.openTask(id);
  }

  // --- Sheets ----------------------------------------------------------------

  openSheet(sheet: Sheet): void {
    this.set({ sheet, problem: null });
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

  /** Catches a thought. Nothing is decided now; it waits in the tray. */
  async capture(thought: string): Promise<void> {
    const text = thought.trim();
    if (text === '') {
      this.closeSheet();
      return;
    }
    await this.store.addToTray(text);
    this.set({ tray: [...this.state.tray, text], sheet: null, status: STATUS.caught });
  }

  // --- The tray and waiting ---------------------------------------------------

  /** Turns one thought into a task as it stands, with no assistant involved. */
  async makeTask(thought: string): Promise<void> {
    const task = await this.store.createTask({ title: thought }, this.state.today);
    await this.store.removeFromTray(thought);
    this.set({ tasks: [...this.state.tasks, task], tray: without(this.state.tray, thought) });
    this.fillEmptyRun();
  }

  async dropThought(thought: string): Promise<void> {
    await this.store.removeFromTray(thought);
    this.set({ tray: without(this.state.tray, thought) });
  }

  /** Hands the whole tray to the assistant, which returns tasks with a first step and an estimate. */
  async sortTray(): Promise<void> {
    const assistant = this.host.assistant();
    const thoughts = this.state.tray;
    if (!assistant || thoughts.length === 0 || this.state.sorting) return;

    this.set({ sorting: true, problem: null });
    try {
      const drafts = await sortThoughts(assistant, thoughts, this.state.today);
      const created: Task[] = [];
      for (const draft of drafts) created.push(await this.store.createTask(draft, this.state.today));
      // Only clear the tray once tasks exist, so a failed request never loses a thought.
      if (created.length > 0) for (const thought of thoughts) await this.store.removeFromTray(thought);
      this.set({
        tasks: [...this.state.tasks, ...created],
        tray: created.length > 0 ? this.state.tray.filter((t) => !thoughts.includes(t)) : this.state.tray,
      });
      this.fillEmptyRun();
    } catch (error) {
      this.set({ problem: error instanceof Error ? error.message : 'Sorting did not work this time.' });
    } finally {
      this.set({ sorting: false });
    }
  }

  /** What the user was waiting on has arrived, so the task becomes active again. */
  async gotIt(task: Task): Promise<void> {
    await this.saveTask(receiveWaiting(task));
    this.fillEmptyRun();
  }

  // --- Internals -------------------------------------------------------------

  private set(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch };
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

  /** Builds a run when there was nothing to do and a task has just appeared. */
  private fillEmptyRun(): void {
    if (this.state.run.length > 0) return;
    this.set({ run: buildRun(this.state.tasks, this.state.progress.energy, this.state.today), position: 0 });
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
