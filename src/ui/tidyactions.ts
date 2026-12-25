/** Notes that are not where they belong: finished tasks not yet in the archive, and logs still kept by day. */

import { planMoves, shouldAskTidy, tidyOffer } from '../core/tidy.ts';
import type { TidyMoves, TidyOffer } from '../core/tidy.ts';
import type { Day } from '../core/types.ts';
import { ThoughtActions } from './thoughtactions.ts';

const COULD_NOT_MOVE = 'Some notes could not be moved. They are where they were, and nothing was lost.';

interface Clutter {
  moves: TidyMoves;
  dailyLogs: Day[];
}

export abstract class TidyActions extends ThoughtActions {
  /** The tidy question, only while a card is waiting: it never comes between the person and a timer, a win or "Did you get to it?". */
  get tidyQuestion(): TidyOffer | null {
    const { ready, phase, tidyOffer: offer } = this.state;
    return ready && phase === 'card' ? offer : null;
  }

  /** Whether to say that the tidy is done, in the question's place. */
  get saysTidied(): boolean {
    const { ready, phase, tidied } = this.state;
    return ready && phase === 'card' && tidied;
  }

  /** "Yes, tidy". The answer is remembered, so strays that turn up later are tidied without another question. */
  async tidy(): Promise<void> {
    this.host.saveTidyConsent({ answer: 'yes', version: this.host.version() });
    // The question goes as soon as it is answered, so a second press cannot start a tidy over the first.
    this.set({ tidyOffer: null });
    await this.tidyAndSay(await this.clutter());
  }

  /** "Not now": nothing moves, and the question waits for the next version. */
  async tidyLater(): Promise<void> {
    this.host.saveTidyConsent({ answer: 'notNow', version: this.host.version() });
    this.set({ tidyOffer: null });
  }

  /**
   * Puts the question whatever was answered before, or tidies at once after a yes, for the command
   * that asks on request. False when there is nothing to tidy.
   */
  async offerTidy(): Promise<boolean> {
    const clutter = await this.clutter();
    const offer = offerFor(clutter);
    if (offer === null) {
      this.set({ tidyOffer: null });
      return false;
    }
    if (this.host.tidyConsent().answer === 'yes') await this.tidyAndSay(clutter);
    // The question and "Tidied" share one place, so asking again takes the older word away.
    else this.set({ tidyOffer: offer, tidied: false });
    return true;
  }

  /** On opening: puts reopened notes back, then tidies without a word what the person has agreed to, or asks. */
  protected async lookAtShelves(): Promise<void> {
    const clutter = await this.clutter();
    // Whoever cleared `done` in a finished note has said already that it is open again.
    for (const id of clutter.moves.toTasks) await this.store.moveTask(id, 'tasks');

    const offer = offerFor(clutter);
    if (offer === null) return;
    const consent = this.host.tidyConsent();
    if (consent.answer === 'yes') await this.tidyUp(clutter);
    else if (shouldAskTidy(consent, this.host.version())) this.set({ tidyOffer: offer });
  }

  private async clutter(): Promise<Clutter> {
    const [shelves, dailyLogs] = await Promise.all([this.store.loadShelves(), this.store.loadDailyLogs()]);
    return { moves: planMoves(this.state.tasks, shelves), dailyLogs };
  }

  /** One after another, so that two writes never meet in the same month's note. False when the store refused any of them. */
  private async tidyUp({ moves, dailyLogs }: Clutter): Promise<boolean> {
    let allDone = true;
    for (const id of moves.toArchive) allDone = (await this.store.moveTask(id, 'archive')) && allDone;
    for (const day of dailyLogs) allDone = (await this.store.mergeDailyLog(day)) && allDone;
    return allDone;
  }

  /** Says how it went in the question's own place, and never on the status line, which may still offer an Undo. */
  private async tidyAndSay(clutter: Clutter): Promise<void> {
    const allDone = await this.tidyUp(clutter);
    if (allDone) this.set({ tidyOffer: null, problem: null, tidied: true });
    else this.set({ tidyOffer: null, problem: COULD_NOT_MOVE });
  }
}

/** The question these notes amount to, or null when a yes would move none of them. */
function offerFor({ moves, dailyLogs }: Clutter): TidyOffer | null {
  return tidyOffer(moves.toArchive.length, dailyLogs.length);
}
