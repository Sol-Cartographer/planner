/** Catching thoughts, and making tasks of them. */

import { sortThoughts } from '../ai/assistant.ts';
import type { RunCard, Task, TaskDraft } from '../core/types.ts';
import { STATUS, closing } from './sessionstate.ts';
import { SheetActions } from './sheetactions.ts';

export abstract class ThoughtActions extends SheetActions {
  /** Whether sorting the tray gives thoughts a first step and a length, or makes each a task as written. */
  get assisted(): boolean {
    return this.host.assistant() !== null;
  }

  /**
   * Catches a thought, which becomes a task at once while the card on screen stays where it is.
   * `source` is the note it was sent from. False when it could not be saved, so a screen can keep the words.
   */
  async capture(thought: string, source: string | null = null): Promise<boolean> {
    const text = thought.trim();
    if (text === '') {
      this.closeSheet();
      return true;
    }
    const asked = this.state;
    const drafts = await this.draftsFrom(text);
    const created = await this.save(this.create(drafts, source));
    if (!created) return false;
    this.takeIn(created);
    this.set({ ...closing(asked, this.state), status: this.savedLine(created, asked.run.length === 0) });
    return true;
  }

  /** Turns one thought from the tray into a task as it stands. */
  async makeTask(thought: string): Promise<void> {
    await this.moveOutOfTray(thought, [{ title: thought }]);
  }

  /** False when the tray could not be written. */
  async dropThought(thought: string): Promise<boolean> {
    const isOut = await this.save(this.store.removeFromTray(thought).then(() => true));
    if (!isOut) return false;
    const index = this.state.tray.indexOf(thought);
    this.set({ tray: this.state.tray.filter((_, place) => place !== index) });
    return true;
  }

  /** Turns the whole tray into tasks, one thought after the other, so that whatever goes wrong loses none and doubles one at most. */
  async sortTray(): Promise<void> {
    const { tray: thoughts, sorting } = this.state;
    if (thoughts.length === 0 || sorting) return;
    this.set({ sorting: true });
    for (const thought of thoughts) {
      if (!(await this.moveOutOfTray(thought, await this.draftsFrom(thought)))) break;
    }
    this.set({ sorting: false });
  }

  /** The thought leaves the tray only once its tasks are there. False when either could not be saved. */
  private async moveOutOfTray(thought: string, drafts: readonly TaskDraft[]): Promise<boolean> {
    const created = await this.save(this.create(drafts));
    if (!created) return false;
    this.takeIn(created);
    return this.dropThought(thought);
  }

  /** The tasks in one thought. Without an assistant, or when it fails, the thought is a task as written. */
  private async draftsFrom(thought: string): Promise<TaskDraft[]> {
    const assistant = this.host.assistant();
    const sorted = assistant ? await sortThoughts(assistant, [thought], this.state.today).catch(() => []) : [];
    return sorted.length > 0 ? sorted : [{ title: thought }];
  }

  private async create(drafts: readonly TaskDraft[], source: string | null = null): Promise<Task[]> {
    const created: Task[] = [];
    for (const draft of drafts) created.push(await this.store.createTask({ ...draft, source }, this.state.today));
    return created;
  }

  /** Where a caught thought went. An emptied run is built anew from everything, so its first card can be an older task. */
  private savedLine(created: readonly Task[], wasEmpty: boolean): string {
    const isNew = (card: RunCard | null) => created.some((task) => task.id === card?.task.id);
    if (wasEmpty && isNew(this.card)) return STATUS.firstCard;
    return this.state.run.some(isNew) ? STATUS.savedToday : STATUS.savedAway;
  }
}
