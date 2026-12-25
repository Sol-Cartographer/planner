/** Finishing the card on screen, for good or until it comes back. */

import { toMoment } from '../core/dates.ts';
import { finishTask, wasFinishedElsewhere } from '../core/finishing.ts';
import type { Finish } from '../core/finishing.ts';
import { isOpen } from '../core/rank.ts';
import { applyReward, rewardForFinish } from '../core/rewards.ts';
import type { Day, Task } from '../core/types.ts';
import { CardActions } from './cardactions.ts';
import { backWords } from './format.ts';
import { STATUS } from './sessionstate.ts';

export abstract class FinishActions extends CardActions {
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
      // One that was finished on another device was paid there.
      const isPaid = wasFinishedElsewhere(before, finish) || (await this.payFinish(before));
      if (!isPaid) return;
      await this.abandonTimer();
      this.log(`finished “${after.title}”${phase === 'won' ? '' : ' (already done)'}`);
      this.advance(after.id, finishedLine(after, today));
      // A note that cannot be moved is still read where it is, so the finish stands.
      if (!isOpen(after)) await this.store.moveTask(after.id, 'archive');
      await this.day.dropAhead(after);
    });
  }

  /** Finished some other way, with no timer and no win screen. It earns the same. */
  alreadyDone(): Promise<void> {
    return this.finish(null, '');
  }

  /** Pays for a finish, once a day for each task. False when that could not be saved. */
  private async payFinish(task: Task): Promise<boolean> {
    const reward = rewardForFinish(task, this.state.today);
    return reward === null || this.changeProgress((progress) => applyReward(progress, reward));
  }
}

function finishedLine({ done, reviewOn }: Task, today: Day): string {
  return done === null && reviewOn !== null ? `Finished. Back ${backWords(reviewOn, today)}.` : STATUS.finished;
}
