/** What is done to the card on screen, and which card that is. */

import { smallerStep } from '../ai/assistant.ts';
import { currentBlock } from '../core/dayrows.ts';
import { isOpen, rankTasks } from '../core/rank.ts';
import { applyReward, rewardForFinish, setEnergy } from '../core/rewards.ts';
import { broughtUp, buildRun, toCard, toppedUp, withNewest, withoutCard, withoutIdleCards } from '../core/run.ts';
import { respondToStuck } from '../core/stuck.ts';
import { deferTask, finishTask, putAway, rateExpected, receiveWaiting, undoPutOff } from '../core/tasks.ts';
import type { Day, Energy, RunCard, StuckReason, Task } from '../core/types.ts';
import { STATUS, closing } from './sessionstate.ts';
import { TimerActions } from './timeractions.ts';

export abstract class CardActions extends TimerActions {
  /** Tasks passed over with "Another", so that they are not offered straight back. */
  private readonly passedOver = new Set<string>();
  /** The run and the task as the last "Not today" found them. */
  private putOff: { run: RunCard[]; position: number; before: Task } | null = null;

  /** Whether "Another" has a different card to show. A key that would change nothing is not drawn. */
  get canSwitch(): boolean {
    if (!this.card) return false;
    const isLast = this.state.position === this.state.run.length - 1;
    return !isLast || this.freshTask() !== undefined;
  }

  /**
   * The task that has time set aside now, unless it is on screen or was dealt with already in this run.
   * It is only offered: the card never changes by itself.
   */
  get plannedNow(): Task | null {
    const { phase, blocks, tasks, today, minute, run, position } = this.state;
    if (phase !== 'card') return null;
    const id = currentBlock(blocks, tasks, today, minute)?.taskId;
    const seen = run.slice(0, position + 1).some((card) => card.task.id === id);
    return id === undefined || seen ? null : this.taskById(id);
  }

  /** The whole task is finished. */
  finish(felt: number | null, pickUp: string): Promise<void> {
    return this.withCard(async (card) => {
      const { today, phase } = this.state;
      const answered = this.withAnswers(felt, pickUp);
      const changed = await this.changeTask(card.task.id, (task) => finishTask(answered(task), today));
      if (!changed) return;
      const { id } = changed.after;
      // One that was finished on another device meanwhile was paid there.
      const isPaid = !isOpen(changed.before) || (await this.changeProgress((progress) => applyReward(progress, rewardForFinish(changed.before))));
      if (!isPaid) return;
      await this.abandonTimer();
      this.log(`finished “${changed.after.title}”${phase === 'won' ? '' : ' (already done)'}`);
      this.advance(id, STATUS.finished);
      // A note that cannot be moved is still read where it is, so the finish stands.
      await this.store.moveTask(id, 'archive');
      await this.day.dropAhead(id);
    });
  }

  /** Finished some other way, with no timer and no win screen. It earns the same. */
  alreadyDone(): Promise<void> {
    return this.finish(null, '');
  }

  /** From the win screen: more to do another time. */
  keep(felt: number | null, pickUp: string): Promise<void> {
    return this.withCard(async ({ task: { id } }) => {
      const changed = await this.changeTask(id, this.withAnswers(felt, pickUp));
      if (changed) this.advance(changed.after.id, STATUS.kept);
    });
  }

  /** Puts the task away until tomorrow. This is the one explicit "not now", so it is what counts towards dread. */
  notToday(): Promise<void> {
    return this.withCard(async ({ task: { id } }) => {
      const { today } = this.state;
      const changed = await this.changeTask(id, (task) => putAway(deferTask(task, today), today));
      if (!changed) return;
      await this.abandonTimer();
      const { run, position } = this.state;
      this.putOff = { run, position, before: changed.before };
      this.set({
        run: withoutCard(run, position, id),
        phase: 'card',
        timer: null,
        asked: null,
        sheet: null,
        status: STATUS.putAway,
        canUndo: true,
      });
    });
  }

  /**
   * "Not today" for a task that is not on screen, as it was said on this day. That can be a day that is over, and then
   * the task is back already.
   */
  async postpone(id: string, day: Day): Promise<void> {
    const changed = await this.changeTask(id, (task) => putAway(deferTask(task, day), day));
    const { run, position, phase, today } = this.state;
    // While a card is being worked none leaves the run; those put away go once it is at rest.
    if (changed && phase === 'card') this.set({ run: withoutIdleCards(run, position, today) });
  }

  /** Takes the last "Not today" back: the run is as it was, and what was written in the note since stays. */
  async undoNotToday(): Promise<void> {
    const { putOff } = this;
    if (!putOff || !this.state.canUndo) return;
    const { run, position, before } = putOff;
    if (await this.changeTask(before.id, (task) => undoPutOff(task, before))) {
      this.set({ run: withNewest(run, this.state.tasks), position, status: STATUS.next });
    } else if (this.taskById(before.id)) {
      // It could not be saved just now, and can be tried again.
      this.set({ canUndo: true });
    } else {
      this.set({ status: STATUS.gone });
    }
  }

  /** How bad a dreaded task is expected to feel, asked before it is started. */
  async expect(value: number): Promise<void> {
    if (this.card) await this.changeTask(this.card.task.id, (task) => rateExpected(task, value));
  }

  /** Answers "What is in the way?" by making the card smaller, with the assistant's help when there is one. */
  async stuck(reason: StuckReason): Promise<void> {
    const { card } = this;
    if (!card) return;
    const abandoned = this.abandonTimer();
    this.set({ phase: 'card', timer: null, asked: null });
    const asked = this.state;
    await abandoned;

    const { step: builtIn, seconds, flagDread, energy } = respondToStuck(reason);
    const assistant = this.host.assistant();
    const onCard = { title: card.task.title, step: card.step };
    // The built-in answer is always good enough, so a failed request is not worth a word.
    const step = assistant ? await smallerStep(assistant, onCard, reason).catch(() => builtIn) : builtIn;

    // An assistant takes a while, and by now the person may have started or left this card.
    if (this.card?.task.id === card.task.id && this.state.phase === 'card') {
      const smaller = { ...this.card, step, miniIndex: null, seconds };
      const run = this.state.run.map((other) => (other === this.card ? smaller : other));
      this.set({ run, ...closing(asked, this.state), status: STATUS.smaller });
    }
    if (flagDread) await this.changeTask(card.task.id, (task) => ({ ...task, flaggedDread: true }));
    if (energy) await this.changeProgress((progress) => setEnergy(progress, energy, this.state.today));
  }

  /** Sets how much the day holds. A run that is being worked is left alone; one that waits is built again. */
  async setEnergy(energy: Energy): Promise<void> {
    const { today } = this.state;
    const saved = await this.changeProgress((progress) => setEnergy(progress, energy, today));
    if (!saved || this.state.phase !== 'card') return;
    this.passedOver.clear();
    this.set({ run: buildRun(this.state.tasks, energy, today), position: 0 });
  }

  /**
   * Shows a different card: a task from outside the run in this one's place, or else the next one,
   * with this one behind those still to come. Switching is never counted against the task.
   */
  async another(): Promise<void> {
    const { card } = this;
    if (!card) return;
    if (!this.canSwitch) {
      this.set({ sheet: null, status: STATUS.onlyOne });
      return;
    }
    const fresh = this.freshTask();
    const abandoned = this.abandonTimer();
    this.passedOver.add(card.task.id);
    const { run, position } = this.state;
    const reordered = fresh
      ? run.map((other, index) => (index === position ? toCard(fresh, card.role) : other))
      : [...run.slice(0, position), ...run.slice(position + 1), card];
    this.set({ run: reordered, phase: 'card', timer: null, asked: null, sheet: null, status: STATUS.another });
    await abandoned;
  }

  /** Brings a later card of the run onto the screen. One already dealt with cannot be chosen. */
  show(chosen: number): void {
    const card = this.state.run[chosen];
    if (card && chosen >= this.state.position) this.showCard(card.task.id);
  }

  /** Whether the card of this task can be shown now. While another one is being worked or asked about, it cannot. */
  canShowCard(id: string): boolean {
    return this.state.phase === 'card' || this.card?.task.id === id;
  }

  /**
   * Shows the card of any open task, also one that is not in the run or was dealt with already. While a
   * timer runs or a question is open it only leads back to that card, so that neither is dropped.
   */
  showCard(id: string): void {
    const task = this.taskById(id);
    if (!task || !isOpen(task)) return;
    const cardStays = this.state.phase !== 'card' || this.card?.task.id === id;
    if (cardStays) this.set({ mode: 'calm', sheet: null });
    else this.putOnScreen(task, this.plannedNow?.id === id ? STATUS.planned : STATUS.next);
  }

  /** Start on the Day: the card comes up and its timer begins. A timer or question that is open is only led back to. */
  startCard(id: string): void {
    this.showCard(id);
    if (this.card?.task.id === id) this.start();
  }

  /** Shows the task that has time set aside now. */
  bringUp(): void {
    if (this.plannedNow) this.showCard(this.plannedNow.id);
  }

  /** One more card once the run is complete, for a day that has more in it. */
  oneMore(): void {
    const { run, tasks, today } = this.state;
    const next = rankTasks(tasks, today).find((task) => !this.isInRun(task));
    if (next) this.set({ run: [...run, toCard(next, 'bonus')], phase: 'card', status: STATUS.next });
  }

  /** Adds a put-away task to the end of today's run, because it was asked for by name. */
  async bringToday(task: Task): Promise<void> {
    const changed = await this.changeTask(task.id, (now) => ({ ...now, reviewOn: null }));
    const newest = this.taskById(task.id);
    if (changed && newest && !this.isInRun(newest)) this.set({ run: [...this.state.run, toCard(newest, 'bonus')] });
  }

  /** What the task was waiting on has arrived. */
  async gotIt(task: Task): Promise<void> {
    if (!(await this.changeTask(task.id, receiveWaiting))) return;
    const { run, tasks, progress, today } = this.state;
    this.set({ run: toppedUp(run, tasks, progress.energy, today) });
  }

  private advance(id: string, status: string): void {
    // When the card left while it was being saved, the next one is on screen already.
    const position = this.card?.task.id === id ? this.state.position + 1 : this.state.position;
    this.set({ position, phase: 'card', timer: null, asked: null, reward: null, status });
  }

  private putOnScreen(task: Task, status: string): void {
    void this.abandonTimer();
    const run = broughtUp(this.state.run, this.state.position, task);
    this.set({ run, phase: 'card', timer: null, asked: null, mode: 'calm', sheet: null, status });
  }

  private isInRun(task: Task): boolean {
    return this.state.run.some((card) => card.task.id === task.id);
  }

  /** The best task outside the run that was not passed over: what "Another" brings in. */
  private freshTask(): Task | undefined {
    const { tasks, today } = this.state;
    return rankTasks(tasks, today).find((task) => !this.isInRun(task) && !this.passedOver.has(task.id));
  }
}
