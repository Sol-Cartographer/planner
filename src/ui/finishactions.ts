/** Finishing the card on screen, for good or until it comes back, and taking that back. */

import { toMoment } from '../core/dates.ts';
import { finishTask, undoChange, wasFinishedElsewhere } from '../core/finishing.ts';
import type { Finish } from '../core/finishing.ts';
import { isOpen } from '../core/rank.ts';
import { applyReward, rewardForFinish } from '../core/rewards.ts';
import type { Block, Day, Task } from '../core/types.ts';
import { CardActions } from './cardactions.ts';
import { backWords } from './format.ts';
import { STATUS } from './sessionstate.ts';

export abstract class FinishActions extends CardActions {
  /** The finishes that were paid here, by day and task, because a note forgets one that is taken back. */
  private readonly paid = new Set<string>();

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
      this.advance(after.id, finishedLine(after, today));
      const cleared = this.clearAway(after);
      if (isOurs && wasOnScreen) {
        const open = answered(before);
        this.wayBack = { card: { ...card, task: open }, place, putBack: () => this.unfinish(open, after, cleared) };
        this.set({ canUndo: true });
      }
      await cleared;
    });
  }

  /** Finished some other way, with no timer and no win screen. It earns the same. */
  alreadyDone(): Promise<void> {
    return this.finish(null, '');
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
  private async unfinish(before: Task, after: Task, cleared: Promise<Block[]>): Promise<boolean> {
    const freed = await cleared;
    const changed = await this.changeTask(after.id, (task) => undoChange(task, before, after));
    if (!changed) return false;
    this.log(`took back that “${changed.after.title}” was finished`);
    await this.store.moveTask(changed.after.id, 'tasks');
    await this.day.giveBack(freed);
    return true;
  }
}

function finishedLine({ done, reviewOn }: Task, today: Day): string {
  return done === null && reviewOn !== null ? `Finished. Back ${backWords(reviewOn, today)}.` : STATUS.finished;
}
