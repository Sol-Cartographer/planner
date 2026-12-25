import type { AiProvider } from '../ai/provider.ts';
import { smallerStep, sortThoughts } from '../ai/assistant.ts';
import { minuteOfDay } from '../core/alerts.ts';
import { parseDay, toDay } from '../core/dates.ts';
import { plainLogLine } from '../core/logline.ts';
import { nextNoteText, nextUp } from '../core/next.ts';
import { isDreaded, rankTasks } from '../core/rank.ts';
import { applyReward, openDay, payComeback, rewardForFinish, rewardForKeepingGoing, rewardForStart, setEnergy } from '../core/rewards.ts';
import { RUN_SIZE, buildRun, runLedBy, toCard } from '../core/run.ts';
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
import { planMoves, shouldAskTidy, tidyOffer } from '../core/tidy.ts';
import type { TidyConsent, TidyMoves, TidyOffer } from '../core/tidy.ts';
import { KEEP_GOING_SECONDS, askedLine, newSavedTimer, secondsLeft, timerStanding } from '../core/timer.ts';
import type { SavedTimer, TimerKind } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Appointment, Day, Energy, Progress, Reward, RunCard, StuckReason, Task, TaskDraft } from '../core/types.ts';
import type { Look } from '../settings.ts';
import type { Store } from '../store/store.ts';

export type Mode = 'calm' | 'full';
/**
 * Where the current card is in its small life: waiting, being worked on, just won, or `asked`:
 * its timer was found long ended with nobody watching, and the person is asked whether they got to it.
 */
export type Phase = 'card' | 'running' | 'won' | 'asked';
export type Sheet = 'stuck' | 'capture' | 'look' | 'edit';

export interface Timer {
  total: number;
  left: number;
  /** Whether Start or "Keep going" began it, so a screen can word the running card to match. */
  kind: TimerKind;
}

/** What the screens need to ask "Did you get to it?". */
export interface Asked {
  /** The kind of timer being asked about. */
  kind: TimerKind;
  /** When the start was, as far as it is kind to say: "You started this 32 minutes ago." or "You started this earlier." */
  line: string;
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
  /** Set exactly while `phase` is `asked`. */
  asked: Asked | null;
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
  /** The tidy question to put to the person, or null when there is nothing to ask. */
  tidyOffer: TidyOffer | null;
  /** True from a successful "Yes, tidy" until the person does anything else. */
  tidied: boolean;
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
  /**
   * Told once a timer of this many seconds has begun and been saved, so the app can arrange for
   * something outside itself to ring at the end. It may do nothing, and a failure is ignored.
   */
  timerStarted(seconds: number): void;
  /** The plugin's version; "Not now" to the tidy question is remembered against it. */
  version(): string;
  /** What the person answered about tidying notes that already existed. */
  tidyConsent(): TidyConsent;
  saveTidyConsent(consent: TidyConsent): void;
}

/** The notes that are not where they belong: task notes on the wrong shelf, and logs still kept by day. */
interface Clutter {
  moves: TidyMoves;
  dailyLogs: Day[];
}

type Listener = () => void;

const TICK_MS = 1000;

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
  notYet: 'Ready when you are',
} as const;

const TIDY_PROBLEM = 'Some notes could not be moved. They are where they were, and nothing was lost.';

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
  /**
   * The timer in progress or being asked about, as it is kept in the store. It carries the reward
   * for this start, which is paid when the timer ends in a win and never at the press of Start.
   */
  private current: SavedTimer | null = null;
  /** Settles once the store has `current`, so the reward is never looked for before it was written. */
  private timerSaved: Promise<void> = Promise.resolve();
  /** The text of the note that says what is next, as last handed to the store; null until the first. */
  private nextHanded: string | null = null;
  /** Settles once the store has that text. Each write waits for the one before, so two quick changes cannot land out of order. */
  private nextSaved: Promise<void> = Promise.resolve();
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
      asked: null,
      status: STATUS.first,
      reward: null,
      sorting: false,
      problem: null,
      canUndo: false,
      tidyOffer: null,
      tidied: false,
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

  /**
   * The tidy question as the screen may show it now: only while a card is waiting. It never comes
   * between the person and a running timer, a win, or "Did you get to it?"; it waits its turn.
   */
  get tidyQuestion(): TidyOffer | null {
    const { ready, phase, tidyOffer: offer } = this.state;
    return ready && phase === 'card' ? offer : null;
  }

  /** Whether to say the tidy is done, in the question's place and under the question's own conditions. */
  get saysTidied(): boolean {
    const { ready, phase, tidied } = this.state;
    return ready && phase === 'card' && tidied;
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
   * A timer that was running when the planner was last seen is picked up where real time has left it.
   */
  async open(): Promise<void> {
    if (this.state.phase === 'running') return;
    const today = toDay(this.host.now());
    const [tasks, tray, appointments, saved, savedTimer] = await Promise.all([
      this.store.loadTasks(),
      this.store.loadTray(),
      this.store.loadAppointments(today, today),
      this.store.loadProgress(),
      this.store.loadTimer(),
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
      timer: null,
      asked: null,
      status: returning ? STATUS.returning : STATUS.first,
      // Asked afresh below from the notes as they are now, so a reload never shows a stale question.
      tidyOffer: null,
    });
    this.current = null;
    this.cardShownAt = this.host.now().getTime();
    void this.log(`opened · layout ${this.state.look.layout}`);
    if (savedTimer) await this.resume(savedTimer);
    // Thoughts added from outside (a Shortcut, a hand-edited note) become tasks without being asked.
    if (tray.length > 0) await this.sortTray();
    await this.lookAtShelves();
  }

  /** Starts a fresh day when the date has changed since the run was built, for an app left open overnight. */
  async rollOver(): Promise<void> {
    if (this.state.ready && toDay(this.host.now()) !== this.state.today) await this.open();
  }

  /** Reads the tray again, after a thought was added to it from outside this view. */
  async refreshTray(): Promise<void> {
    this.set({ tray: await this.store.loadTray() });
  }

  /**
   * Picks up a timer kept by an earlier opening, or by the other device. Its card comes to the front
   * and the ordinary tick decides the rest from real time: still running, just ended, or long ended.
   * A timer whose task is gone or done has nothing to return to and is forgotten without a word.
   */
  private async resume(saved: SavedTimer): Promise<void> {
    const task = this.state.tasks.find((candidate) => candidate.id === saved.task);
    if (!task || task.done !== null) {
      await this.store.clearTimer();
      return;
    }
    this.current = saved;
    this.set({
      run: runLedBy(this.state.run, task),
      position: 0,
      phase: 'running',
      timer: { total: saved.seconds, left: secondsLeft(saved, this.host.now()), kind: saved.kind },
    });
    this.startTicking();
    this.tick();
  }

  /** Stops the countdown; the saved timer stays, so the next opening picks it up. Call when the view is closed. */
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

  /**
   * Starts the card's timer. The wait since the card appeared is logged, to compare layouts.
   * While "Did you get to it?" is open the press does nothing: the question holds a reward, and a
   * fresh start would throw it away unanswered.
   */
  start(): void {
    const card = this.card;
    if (!card || this.state.phase === 'asked') return;

    const task = this.latest(card.task);
    const reward = rewardForStart(task, this.state.today);
    const waited = Math.round((this.host.now().getTime() - this.cardShownAt) / 1000);
    void this.log(`started “${task.title}” after ${waited}s · layout ${this.state.look.layout}`);
    void this.saveTask(startTask(task, this.state.today));
    this.beginTimer(task, 'start', card.seconds, reward);
  }

  /**
   * From the win screen: a longer timer on the same card. It is counted as a start and pays what a
   * start pays, when it ends in a win. What the win screen had collected is saved first, because the
   * screen is about to be replaced by the running card.
   */
  async keepGoing(felt: number | null = null, pickUp = ''): Promise<void> {
    const card = this.card;
    if (!card || this.state.phase !== 'won') return;

    let task = this.latest(card.task);
    if (felt !== null) task = rateFelt(task, felt);
    task = { ...task, pickUp: pickUp.trim() || task.pickUp };
    void this.log(`kept going on “${task.title}”`);
    await this.saveTask(startTask(task, this.state.today));
    this.beginTimer(task, 'keep-going', KEEP_GOING_SECONDS, rewardForKeepingGoing());
  }

  /** Begins a timer of real time on the card's task: kept in the store first, then counted down on screen. */
  private beginTimer(task: Task, kind: TimerKind, seconds: number, reward: Reward | null): void {
    const timer = newSavedTimer(task.id, kind, this.host.now(), seconds, reward);
    this.current = timer;
    this.timerSaved = this.store.saveTimer(timer).catch(() => undefined);
    void this.timerSaved.then(() => this.handOff(seconds));
    this.set({ phase: 'running', sheet: null, reward: null, timer: { total: seconds, left: seconds, kind } });
    this.startTicking();
  }

  /** Lets the host arrange a ring at the end. Whatever goes wrong there, the timer here runs on. */
  private handOff(seconds: number): void {
    try {
      this.host.timerStarted(seconds);
    } catch {
      // The hand-off is a convenience on top of the timer, never a condition of it.
    }
  }

  /**
   * Advances the countdown from the wall clock, so a sleeping tab or phone cannot stretch it. A timer
   * seen reaching zero is a win. One found long past its end proves nothing either way, so the person is asked.
   */
  tick(): void {
    const timer = this.state.timer;
    const current = this.current;
    if (!timer || !current) return;
    const now = this.host.now();
    const standing = timerStanding(current, now);
    if (standing === 'unattended') {
      this.ask(current, now);
    } else if (standing === 'ended') {
      const title = this.card?.task.title ?? 'Focus';
      this.host.notify('Time is up', `${title}. Stopping here counts.`);
      void this.win('ran to zero');
    } else {
      const left = secondsLeft(current, now);
      if (left !== timer.left) this.set({ timer: { ...timer, left } });
    }
  }

  /** Puts "Did you get to it?" on the card. The saved timer stays until the question is answered. */
  private ask(timer: SavedTimer, now: Date): void {
    this.stopTimer();
    this.set({ phase: 'asked', timer: null, asked: { kind: timer.kind, line: askedLine(timer, now) } });
  }

  /** Answers "Did you get to it?" with yes: the start is paid and the win screen shown, as if seen to zero. */
  async gotToIt(): Promise<void> {
    if (this.state.phase === 'asked') await this.win('got to it');
  }

  /** Answers "Did you get to it?" with no: the card waits again, with nothing said about it and nothing paid. */
  async notYet(): Promise<void> {
    if (this.state.phase !== 'asked') return;
    await this.abandonTimer();
    this.cardShownAt = this.host.now().getTime();
    this.set({ phase: 'card', asked: null, status: STATUS.notYet });
  }

  /** "I did it": the step is done. Whether the whole task is finished is asked on the win screen. */
  didIt(): Promise<void> {
    return this.win('did the step');
  }

  /** Pays for the start and shows the win screen. Stopping at zero is as much a win as stopping early. */
  private async win(how: string): Promise<void> {
    this.stopTimer();
    const forStart = await this.claimReward();

    // `payComeback` adds its own reward to the progress it returns; only the start reward is applied here.
    const afterStart = forStart ? applyReward(this.state.progress, forStart) : this.state.progress;
    const comeback = payComeback(afterStart);
    const progress = comeback.progress;
    const reward = forStart && comeback.reward ? combine(forStart, comeback.reward) : (forStart ?? comeback.reward);

    // A win that pays nothing writes nothing: this view's copy of the island may be older than the note.
    if (reward) await this.store.saveProgress(progress);
    void this.log(`${how} · “${this.card?.task.title ?? ''}”`);
    this.set({ phase: 'won', timer: null, asked: null, progress, reward });
  }

  /**
   * Takes the reward of the timer in progress, once. The saved timer is the claim ticket: it is
   * removed as the reward is taken, so the same session id can never be paid again, by this view
   * after a reopening or by the other device. If the ticket is already gone, the question was
   * answered elsewhere and nothing is owed here.
   */
  private async claimReward(): Promise<Reward | null> {
    const current = this.current;
    this.current = null;
    if (!current) return null;
    await this.timerSaved;
    const saved = await this.store.loadTimer();
    if (saved?.session !== current.session) return null;
    await this.store.clearTimer();
    return saved.reward;
  }

  /**
   * Gives up the timer in progress or being asked about, and its reward with it: the card was put
   * away, finished another way, made smaller or switched from. The saved copy goes too, unless a
   * newer timer has taken its place.
   */
  private async abandonTimer(): Promise<void> {
    this.stopTimer();
    const current = this.current;
    this.current = null;
    if (!current) return;
    await this.timerSaved;
    const saved = await this.store.loadTimer();
    if (saved?.session === current.session) await this.store.clearTimer();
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
    await this.archive(task);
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
    await this.abandonTimer();
    const task = finishTask(this.latest(card.task), this.state.today);
    const progress = applyReward(this.state.progress, rewardForFinish(card.task));
    await Promise.all([this.saveTask(task), this.store.saveProgress(progress)]);
    await this.archive(task);
    void this.log(`finished “${task.title}” (already done)`);
    this.set({ progress, timer: null, asked: null });
    this.advance(STATUS.finished);
  }

  /**
   * Puts the task away until tomorrow and takes its card out of today's run. This is the one
   * explicit "not now", so it is what counts towards treating a task as dreaded. It can be undone.
   */
  async notToday(): Promise<void> {
    const card = this.card;
    if (!card) return;
    await this.abandonTimer();
    const before = this.latest(card.task);
    const asItWas = { run: this.state.run, position: this.state.position, task: before };
    await this.saveTask(putAway(deferTask(before, this.state.today), this.state.today));
    this.cardShownAt = this.host.now().getTime();
    this.undoable = asItWas;
    this.set({
      run: this.state.run.filter((c) => c.task.id !== card.task.id),
      phase: 'card',
      timer: null,
      asked: null,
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
    await this.abandonTimer();
    this.passedOver.add(card.task.id);

    // Cards before `position` are finished or kept, and are never brought back.
    const reordered = fresh
      ? run.map((c, index) => (index === position ? toCard(fresh, card.role) : c))
      : [...run.slice(0, position), ...run.slice(position + 1), card];
    this.cardShownAt = this.host.now().getTime();
    this.set({ run: reordered, phase: 'card', timer: null, asked: null, sheet: null, status: STATUS.another });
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
    void this.abandonTimer();
    this.cardShownAt = this.host.now().getTime();
    const reordered = [...run.slice(0, position), card, ...run.slice(position, chosen), ...run.slice(chosen + 1)];
    this.set({ run: reordered, phase: 'card', timer: null, asked: null, mode: 'calm', sheet: null, status: STATUS.next });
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
    await this.abandonTimer();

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
    this.set({ phase: 'card', timer: null, asked: null, sheet: null, status: STATUS.smaller });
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
    const appointment = { day: this.state.today, time: padded, title: title.trim(), minutes: null };
    await this.store.addAppointment(appointment);
    this.set({ appointments: [...this.state.appointments, appointment] });
    return true;
  }

  /** What the user was waiting on has arrived, so the task becomes active again. */
  async gotIt(task: Task): Promise<void> {
    await this.saveTask(receiveWaiting(task));
    this.topUpRun();
  }

  // --- The tidy ----------------------------------------------------------------

  /**
   * "Yes, tidy": the notes that were there before the tidy go where they belong, and the answer is
   * remembered, so strays that turn up later are tidied without another question.
   */
  async tidy(): Promise<void> {
    this.host.saveTidyConsent({ answer: 'yes', version: this.host.version() });
    // The question goes as soon as it is answered, so a second press cannot start a tidy over the first.
    this.set({ tidyOffer: null });
    await this.tidyAndSay(await this.clutter());
  }

  /**
   * "Not now": nothing moves, and the question waits for the next version. The status line is left
   * alone, because a new status would withdraw an Undo the person may still want.
   */
  async tidyLater(): Promise<void> {
    this.host.saveTidyConsent({ answer: 'notNow', version: this.host.version() });
    this.set({ tidyOffer: null });
  }

  /**
   * Puts the question whatever was answered before, for the command that asks on request. After a
   * yes there is nothing left to ask, so it tidies. Returns false when there is nothing to tidy.
   */
  async offerTidy(): Promise<boolean> {
    const clutter = await this.clutter();
    const offer = offerFor(clutter);
    if (offer === null) {
      this.set({ tidyOffer: null });
      return false;
    }
    if (this.host.tidyConsent().answer === 'yes') await this.tidyAndSay(clutter);
    // The question and "Tidied" share one place on the page, so asking again takes the older word away.
    else this.set({ tidyOffer: offer, tidied: false });
    return true;
  }

  /**
   * On opening: puts reopened notes back, then tidies what the person has agreed to, or asks.
   * A tidy done here says nothing, whether it worked or not; what could not be moved is still read
   * from where it is and is tried again at the next opening.
   */
  private async lookAtShelves(): Promise<void> {
    const clutter = await this.clutter();
    // A finished note whose `done` was cleared was reopened by the person, in the note. That is their answer already.
    for (const id of clutter.moves.toTasks) await this.store.moveTask(id, 'tasks');

    const offer = offerFor(clutter);
    if (offer === null) return;
    const consent = this.host.tidyConsent();
    if (consent.answer === 'yes') await this.tidyUp(clutter);
    else if (shouldAskTidy(consent, this.host.version())) this.set({ tidyOffer: offer });
  }

  /** Reads which notes are out of place right now, against the tasks as this session holds them. */
  private async clutter(): Promise<Clutter> {
    const [shelves, dailyLogs] = await Promise.all([this.store.loadShelves(), this.store.loadDailyLogs()]);
    return { moves: planMoves(this.state.tasks, shelves), dailyLogs };
  }

  /**
   * Moves every finished note to the archive and joins every daily log into its month, one after
   * another so two writes never meet in the same month note. False when the store refused any of them.
   */
  private async tidyUp({ moves, dailyLogs }: Clutter): Promise<boolean> {
    let allDone = true;
    for (const id of moves.toArchive) allDone = (await this.store.moveTask(id, 'archive')) && allDone;
    for (const day of dailyLogs) allDone = (await this.store.mergeDailyLog(day)) && allDone;
    return allDone;
  }

  /**
   * Tidies because the person asked just now, so they are told how it went: in the question's own
   * place when it worked, which every screen draws, and never on the status line, which may still
   * be announcing a "Not today" that can be taken back.
   */
  private async tidyAndSay(clutter: Clutter): Promise<void> {
    const allDone = await this.tidyUp(clutter);
    if (allDone) this.set({ tidyOffer: null, problem: null, tidied: true });
    else this.set({ tidyOffer: null, problem: TIDY_PROBLEM });
  }

  /**
   * Moves a task's note to the archive as the task is finished. The answer is not looked at: a
   * note that could not be moved stays where it was and is still read, so the finish stands.
   */
  private async archive(task: Task): Promise<void> {
    await this.store.moveTask(task.id, 'archive');
  }

  // --- Internals -------------------------------------------------------------

  /**
   * The one way the state changes. It is also where Undo is withdrawn, so no action has to remember
   * to do it. Undo stands beside the status line that announced its "Not today", so it goes when
   * anything puts a new status there, or when the timer starts and the line reads "Just this step".
   * It also puts the run and the task back exactly as they were, so it goes as soon as the run or any
   * task changes: taking back an older picture would undo whatever was done since.
   *
   * "Tidied" goes by the same rule. It is said until the person does anything else, and each of
   * those changes is the person doing something else.
   *
   * And it is where the note that says what is next is kept up, for the same reason: whatever an
   * action changes, the note follows without the action knowing of it.
   */
  private set(patch: Partial<SessionState>): void {
    const replacesStatus = patch.status !== undefined || patch.phase === 'running';
    const changesWhatUndoRestores = patch.run !== undefined || patch.tasks !== undefined;
    const movesOn = replacesStatus || changesWhatUndoRestores;
    const withdrawsUndo = movesOn && patch.canUndo !== true;
    const withdrawsTidied = movesOn && patch.tidied !== true;
    if (withdrawsUndo) this.undoable = null;
    this.state = { ...this.state, ...patch, ...(withdrawsUndo && { canUndo: false }), ...(withdrawsTidied && { tidied: false }) };
    for (const listener of this.listeners) listener();
    if (this.state.ready) this.keepNext();
  }

  /**
   * Hands the store the note that says what is next, when what it should say has changed. Nothing
   * waits for the write, and one that fails is passed over in silence: the note is a convenience
   * for a Home Screen widget, and must never fail an action or put a problem on the screen.
   */
  private keepNext(): void {
    const { run, position, tasks, today } = this.state;
    const text = nextNoteText(nextUp(run, position, tasks, today));
    if (text === this.nextHanded) return;
    this.nextHanded = text;
    this.nextSaved = this.nextSaved.then(() => this.store.saveNext(text)).catch(() => undefined);
  }

  private startTicking(): void {
    this.stopTimer();
    this.interval = setInterval(() => this.tick(), TICK_MS);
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
    // Titles are repeated here as typed; made plain, they never add a backlink or a tag to the vault.
    return this.store.appendLog(this.state.today, plainLogLine(`${time} ${line}`));
  }
}

/** The question these out-of-place notes amount to, or null when none of them would be moved by a yes. */
function offerFor({ moves, dailyLogs }: Clutter): TidyOffer | null {
  return tidyOffer(moves.toArchive.length, dailyLogs.length);
}

function combine(a: Reward, b: Reward): Reward {
  return { timber: a.timber + b.timber, stone: a.stone + b.stone, reason: `${a.reason} · ${b.reason}` };
}

function without(list: string[], item: string): string[] {
  const index = list.indexOf(item);
  return index === -1 ? list : [...list.slice(0, index), ...list.slice(index + 1)];
}
