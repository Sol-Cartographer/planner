/** The timer on the card, from Start to the win screen, and "Did you get to it?" when nobody watched it end. */

import { timeIsUp } from '../core/alerts.ts';
import { afterStretch, keepGoingOffer } from '../core/keepgoing.ts';
import type { TimerLengths } from '../core/keepgoing.ts';
import { payWin, rewardForKeepingGoing, rewardForStart } from '../core/rewards.ts';
import { runLedBy, startSeconds } from '../core/run.ts';
import { startTask, withWinAnswers } from '../core/tasks.ts';
import { askedLine, isStillToDo, newSavedTimer, secondsLeft, timerStanding } from '../core/timer.ts';
import type { SavedTimer, TimerKind } from '../core/timer.ts';
import type { Reward, RunCard, Task } from '../core/types.ts';
import { SessionCore } from './sessioncore.ts';
import { STATUS } from './sessionstate.ts';

const TICK_MS = 1000;

export abstract class TimerActions extends SessionCore {
  /** The timer that runs or is asked about. Its saved copy is the ticket for the reward, which is paid only when it ends in a win. */
  private current: SavedTimer | null = null;
  /** Names the stretch of work that was begun last, by its timer. The win screen is about it when that has ended. */
  protected stretch = '';
  /** What the starts that were given up would have paid, by day and task. */
  private readonly owed = new Map<string, Reward>();
  /** Whether that copy could be written. It is waited for, so that the copy is never looked for too early. */
  private written: Promise<boolean> = Promise.resolve(true);
  /** Where to pick the card up, as it was before the win on screen, and as it was saved last while it was typed there. */
  private lineBefore = '';
  private lineSaved = '';
  private interval: ReturnType<typeof setInterval> | null = null;

  /** The timer that runs, as it is saved; null while none does. */
  get running(): SavedTimer | null {
    return this.state.phase === 'running' ? this.current : null;
  }

  /** How long Start usually runs, in minutes. */
  get startMinutes(): number {
    return this.host.startMinutes();
  }

  /** How long Start runs on this card, in seconds. It is asked for each time, so that a change in the settings counts at once. */
  startSeconds(card: RunCard): number {
    return startSeconds(card, this.startMinutes);
  }

  /** How long "Keep going" offers to run, in minutes. */
  get keepGoingOffer(): number {
    return keepGoingOffer(this.state.progress, this.lengths);
  }

  private get lengths(): TimerLengths {
    return { startMinutes: this.startMinutes, keepGoingMinutes: this.host.keepGoingMinutes() };
  }

  /** Starts the card's timer, which runs whatever becomes of the note. */
  start(): void {
    const { card } = this;
    // A fresh start would throw away the reward of a timer that runs or is asked about.
    if (!card || this.state.phase !== 'card') return;
    const { today, look } = this.state;
    const waited = Math.round((this.host.now().getTime() - this.cardShownAt) / 1000);
    this.log(`started “${card.task.title}” after ${waited}s · layout ${look.layout}`);

    const { id } = card.task;
    const owedHere = this.owed.get(`${today} ${id}`);
    this.owed.delete(`${today} ${id}`);
    const reward = owedHere ?? rewardForStart(card.task, today);
    const saving = this.changeTask(id, (task) => startTask(task, today));
    const { session } = this.beginTimer(id, 'start', this.startSeconds(card), reward);
    void saving.then((changed) => {
      if (owedHere) return;
      // The note may know of a start on another device today, which was paid there.
      const owed = changed ? rewardForStart(changed.before, today) : reward;
      if (owed?.reason !== reward?.reason && this.current?.session === session) this.rewriteTimer({ reward: owed });
    });
  }

  /** From the win screen: another timer on the same card. What the screen collected is saved first, because the screen is about to go. */
  keepGoing(felt: number | null = null, pickUp = ''): Promise<void> {
    return this.withCard(async ({ task: { id } }) => {
      const { phase, today } = this.state;
      if (phase !== 'won') return;
      const answered = this.withAnswers(felt, pickUp);
      const changed = await this.changeTask(id, (task) => startTask(answered(task), today));
      if (!changed) return;
      this.log(`kept going on “${changed.after.title}”`);
      this.beginTimer(changed.after.id, 'keep-going', this.keepGoingOffer * 60, rewardForKeepingGoing());
    });
  }

  /** Puts what the win screen asks into the task. On any other screen nothing was asked. */
  protected withAnswers(felt: number | null, pickUp: string): (task: Task) => Task {
    const { lineSaved, lineBefore } = this;
    return this.state.phase === 'won' ? (task) => withWinAnswers(task, felt, pickUp, lineSaved, lineBefore) : (task) => task;
  }

  /** Where the work on the card began, as "Where you left off" said it. */
  protected get leftOff(): string {
    return this.state.phase === 'won' ? this.lineBefore : (this.card?.task.pickUp ?? '');
  }

  /** Puts what the win screen holds into the note, remembers its line, and leaves the screen as it is: the app may not come back to it. */
  async noteAnswers(felt: number | null, pickUp: string): Promise<void> {
    if (!this.card || this.state.phase !== 'won') return;
    const saving = this.changeTask(this.card.task.id, this.withAnswers(felt, pickUp), true);
    const { lineSaved } = this;
    this.lineSaved = pickUp.trim() || lineSaved;
    if (!(await saving)) this.lineSaved = lineSaved;
  }

  /** Counts down from the clock on the wall, so that a sleeping phone cannot stretch the timer. */
  tick(): void {
    const { current } = this;
    const { timer } = this.state;
    if (!timer || !current) return;
    const now = this.host.now();
    const standing = timerStanding(current, now);
    if (standing === 'running') {
      const left = secondsLeft(current, now);
      if (left !== timer.left) this.set({ timer: { ...timer, left } });
    } else if (standing === 'ended') {
      const { title, body } = timeIsUp(this.card?.task.title ?? 'Focus');
      this.host.notify(title, body);
      void this.win('ran to zero');
    } else {
      this.stopTicking();
      this.set({ phase: 'asked', timer: null, asked: { kind: current.kind, step: current.step, line: askedLine(current, now) } });
    }
  }

  /** "I did it". When the step is a mini task that ticks it too, so that it need not be said twice. */
  async didIt(): Promise<void> {
    const { card } = this;
    if (!card || this.state.phase !== 'running') return;
    await this.win('did the step');
    if (card.miniIndex !== null) await this.minis.tick(card.task.id, card.miniIndex, true, card.step);
  }

  /** Yes to "Did you get to it?": paid as if it had been seen to zero. */
  async gotToIt(): Promise<void> {
    if (this.state.phase === 'asked') await this.win('got to it');
  }

  /** No to "Did you get to it?": the card waits again, and nothing is said about it. */
  async notYet(): Promise<void> {
    if (this.state.phase !== 'asked') return;
    await this.abandonTimer();
    this.set({ phase: 'card', asked: null, status: STATUS.notYet });
  }

  /** Picks up a timer kept by an earlier opening or another device. The clock decides the rest: running, just ended or long ended. */
  protected resume(saved: SavedTimer, task: Task): void {
    this.current = saved;
    this.stretch = saved.session;
    this.set({
      run: runLedBy(this.state.run, task),
      position: 0,
      phase: 'running',
      timer: { total: saved.seconds, left: secondsLeft(saved, this.host.now()), kind: saved.kind },
    });
    this.startTicking();
    this.tick();
  }

  /** Asking for help or switching cards must not cost what the start was worth, so the next start on that task today brings it along. */
  protected async abandonTimer(): Promise<void> {
    this.stopTicking();
    const { current } = this;
    const reward = await this.takeReward();
    if (reward && current?.kind === 'start') this.owed.set(`${this.state.today} ${current.task}`, reward);
    if (reward && current?.kind === 'keep-going') this.countGivenUp(current);
  }

  /** Whether the task of this timer is still there and still to be done. */
  private isTaskToDo(timer: SavedTimer): boolean {
    const task = this.taskById(timer.task);
    return task !== null && isStillToDo(task, timer);
  }

  /**
   * Counts a stretch of "Keep going" as given up, unless its task is finished or gone by now. Nobody is told of that, not
   * even when it cannot be saved.
   */
  private countGivenUp(stretch: SavedTimer): void {
    if (!this.isTaskToDo(stretch)) return;
    const counting = this.store.changeProgress((progress) => afterStretch(progress, 'givenUp', this.lengths));
    void counting.then((progress) => this.set({ progress }), () => undefined);
  }

  protected stopTicking(): void {
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
  }

  /** The timer goes with its task when that gets another id. */
  protected retargetTimer(from: string, to: string): void {
    if (this.current?.task === from) this.rewriteTimer({ task: to });
  }

  private beginTimer(task: string, kind: TimerKind, seconds: number, reward: Reward | null): SavedTimer {
    const timer = newSavedTimer(task, kind, this.host.now(), seconds, reward, this.card?.step);
    this.current = timer;
    this.stretch = timer.session;
    this.written = this.store.saveTimer(timer).then(() => true, () => false);
    // Whatever goes wrong with the ring outside the app, the timer here runs on.
    void this.written.then(() => this.host.timerStarted(seconds)).catch(() => undefined);
    this.set({ phase: 'running', sheet: null, reward: null, timer: { total: seconds, left: seconds, kind } });
    this.startTicking();
    return timer;
  }

  private startTicking(): void {
    this.stopTicking();
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  /** Changes the timer in progress, here and in its note, unless another one has taken its place there. */
  private rewriteTimer(change: Partial<SavedTimer>): void {
    const { current } = this;
    if (!current) return;
    const changed = { ...current, ...change };
    this.current = changed;
    const rewrite = async () => {
      const saved = await this.store.loadTimer();
      if (saved?.session === changed.session) await this.store.saveTimer(changed);
    };
    this.written = this.written.then((isWritten) => rewrite().then(() => isWritten, () => isWritten));
  }

  /** Pays for the start and shows the win screen. Stopping at zero is as much a win as stopping early. */
  private win(how: string): Promise<void> {
    return this.withCard(async ({ task: { id, title } }) => {
      this.stopTicking();
      const { current } = this;
      // "I did it" before zero says nothing about the length: the step was smaller than the time.
      const isKeptUp = current?.kind === 'keep-going' && secondsLeft(current, this.host.now()) === 0 && this.isTaskToDo(current);
      const forStart = await this.takeReward();
      let reward: Reward | null = null;
      const paid = await this.changeProgress((progress) => {
        const win = payWin(progress, forStart);
        reward = win.reward;
        return forStart && isKeptUp ? afterStretch(win.progress, 'ranOut', this.lengths) : win.progress;
      });
      this.log(`${how} · “${title}”`);
      if (this.card?.task.id !== id) return;
      this.lineBefore = this.lineSaved = this.card.task.pickUp;
      this.set({ phase: 'won', timer: null, asked: null, reward: paid ? reward : null });
    });
  }

  /**
   * Takes the reward of the timer in progress, once: its ticket goes in the same step as it is taken, so only one view of these
   * notes gets it. With the ticket already gone, nothing is owed here, and nothing counts.
   */
  private async takeReward(): Promise<Reward | null> {
    const { current } = this;
    this.current = null;
    if (!current) return null;
    // A ticket that was never written cannot have been taken by anyone else.
    if (!(await this.written)) return current.reward;
    // One that cannot be taken just now is still there, and is asked about at the next opening.
    const ticket = await this.store.takeTimer(current.session).catch(() => null);
    return ticket?.reward ?? null;
  }
}
