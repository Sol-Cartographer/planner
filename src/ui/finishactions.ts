/** Finishing the card on screen, for good or until it comes back, and opening again what was finished today. */

import { toDay, toMoment } from '../core/dates.ts';
import { doneToday, finishTask, openAgain, undoChange, wasFinishedElsewhere } from '../core/finishing.ts';
import type { DoneLine, Finish } from '../core/finishing.ts';
import { isFinishedSince, isOpen } from '../core/rank.ts';
import { applyReward, rewardForFinish } from '../core/rewards.ts';
import type { Block, Day, Task } from '../core/types.ts';
import { CardActions } from './cardactions.ts';
import { backWords } from './format.ts';
import { STATUS } from './sessionstate.ts';

/** A finish that was made here, and what it takes to take it back. */
interface Finished {
  before: Task;
  after: Task;
  /** The blocks that were freed after it. */
  freed: Promise<Block[]>;
}

export abstract class FinishActions extends CardActions {
  /** The finishes that were paid here, by day and task, because a note forgets one that is taken back. */
  private readonly paid = new Set<string>();
  /** The finishes that were made here, because a note does not say how its task was before. */
  private readonly finishes = new Map<string, Finished>();
  /** What is left to do after each finish, one after the other. It gives the blocks that were freed after the last. */
  private clearing: Promise<Block[]> = Promise.resolve([]);

  /** What was finished today; nothing when that is switched off. */
  get doneToday(): DoneLine[] {
    const { look, tasks, today } = this.state;
    return look.parts.done ? doneToday(tasks, today) : [];
  }

  /** The task on screen is finished: for good, or for this time when it comes back. */
  finish(felt: number | null, pickUp: string): Promise<void> {
    return this.withCard(async (card) => {
      const { today, phase } = this.state;
      const answered = this.withAnswers(felt, pickUp);
      const finish: Finish = { today, moment: toMoment(this.host.now()), knownDone: card.lastDone, leftOff: this.leftOff };
      // The card stays as it is until it goes, or it would be seen as new for a moment.
      const changed = await this.changeTask(card.task.id, (task) => finishTask(answered(task), finish), true);
      if (!changed) return;
      const { before, after } = changed;
      // One that was finished on another device was paid there, and there is nothing here to take back.
      const isOurs = !wasFinishedElsewhere(before, finish);
      if (isOurs && !(await this.payFinish(before))) return;
      await this.abandonTimer();
      this.log(`finished “${after.title}”${phase === 'won' ? '' : ' (already done)'}`);

      const place = this.state.position;
      const wasOnScreen = this.card?.task.id === after.id;
      this.advance(after.id, this.finishedLine(after));
      const freed = this.clearing.then(() => this.clearAway(after));
      this.clearing = freed;
      const finished: Finished = { before: answered(before), after, freed };
      if (isOurs) this.finishes.set(this.finishKey(after), finished);
      if (isOurs && wasOnScreen) {
        this.wayBack = { card: { ...card, task: finished.before }, place, putBack: () => this.unfinish(finished) };
        this.set({ canUndo: true });
      }
      await freed;
    });
  }

  /** When a task is back, in words. Nothing once that day has begun by the clock, because past midnight it is back within the minute. */
  whenBack(day: Day): string | null {
    return day > toDay(this.host.now()) ? backWords(day, this.state.today) : null;
  }

  /** Finished some other way, with no timer and no win screen. It earns the same. */
  alreadyDone(): Promise<void> {
    return this.finish(null, '');
  }

  /** Opens a task again that was finished today, and shows its card. All that this finish changed goes back, as by Undo. */
  async openAgain(id: string): Promise<void> {
    const { today } = this.state;
    // Its note may still be on its way to the archive.
    await this.clearing;
    const changed = await this.changeTask(id, (task) => openAgain(task, today, this.finishes.get(this.finishKey(task))));
    if (!changed) return;
    const { before, after } = changed;
    // A second press finds it open already.
    if (isFinishedSince(before, today)) this.logTakenBack(after);
    this.takeFinishedCardOut(after.id);
    this.joinRun(after);
    this.showCard(after.id);
    await this.store.moveTask(after.id, 'tasks');
    const finish = this.finishes.get(this.finishKey(before));
    if (finish) await this.day.giveBack(await finish.freed);
  }

  /** By day, because a finish is remembered for that long, and by moment, because a task can be finished twice on one. */
  private finishKey({ id, lastDone }: Task): string {
    return `${this.state.today} ${this.keyOf(id)} ${lastDone}`;
  }

  /** Pays for a finish, once a day for each task. False when that could not be saved. */
  private async payFinish(task: Task): Promise<boolean> {
    const { today } = this.state;
    const reward = rewardForFinish(task, today);
    const ticket = `${today} ${this.keyOf(task.id)}`;
    if (!reward || this.paid.has(ticket)) return true;
    const isPaid = await this.changeProgress((progress) => applyReward(progress, reward));
    if (isPaid) this.paid.add(ticket);
    return isPaid;
  }

  /** Puts the note of a finished task where it belongs, and frees the time set aside for it. Gives back the blocks that went. */
  private async clearAway(task: Task): Promise<Block[]> {
    // A note that cannot be moved is still read where it is, so the finish stands.
    if (!isOpen(task)) await this.store.moveTask(task.id, 'archive');
    return this.day.dropAhead(task);
  }

  /** Takes a finish back, once all that belongs to it is done. */
  private async unfinish({ before, after, freed }: Finished): Promise<boolean> {
    const blocks = await freed;
    const changed = await this.changeTask(after.id, (task) => undoChange(task, before, after));
    if (!changed) return false;
    this.logTakenBack(changed.after);
    await this.store.moveTask(changed.after.id, 'tasks');
    await this.day.giveBack(blocks);
    return true;
  }

  private finishedLine({ done, reviewOn }: Task): string {
    const back = done === null && reviewOn !== null ? this.whenBack(reviewOn) : null;
    return back === null ? STATUS.finished : `Finished. Back ${back}.`;
  }

  private logTakenBack({ title }: Task): void {
    this.log(`took back that “${title}” was finished`);
  }

  /** The card a task was finished on leaves the run, where it would go on to say so. */
  private takeFinishedCardOut(id: string): void {
    const { run, position } = this.state;
    const left = run.filter((card, index) => index >= position || card.task.id !== id);
    this.set({ run: left, position: position - (run.length - left.length) });
  }
}
