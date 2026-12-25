/** Catching thoughts, and making tasks of them. */

import { sortThoughts } from '../ai/assistant.ts';
import { leaveWordsOut } from '../core/capture.ts';
import { cleanWords } from '../core/minitasks.ts';
import type { RunCard, Task, TaskDraft } from '../core/types.ts';
import type { Look } from '../settings.ts';
import type { Store } from '../store/store.ts';
import { STATUS, closing } from './sessionstate.ts';
import type { Host } from './sessionstate.ts';
import { SheetActions } from './sheetactions.ts';

export abstract class ThoughtActions extends SheetActions {
  /** The notes that thoughts in the tray were sent from, because the tray itself holds only their words. */
  private readonly sources = new Map<string, string>();
  protected readonly unfollowDraft: () => void;

  constructor(store: Store, host: Host, look: Look) {
    super(store, host, look);
    this.unfollowDraft = host.draft.follow((draft) => this.set({ draft }));
  }

  /** For what is typed in a field where a thought is caught, whichever that is. */
  setDraft(text: string): void {
    this.host.draft.type(text);
  }

  /** Catches what stands in that field, which is empty at once. Words that could not be saved are in it again. */
  async catchDraft(): Promise<void> {
    await this.host.draft.saveTyped((thought) => this.capture(thought));
  }

  /** Whether sorting the tray gives thoughts a first step and a length, or makes each a task as written. */
  get assisted(): boolean {
    return this.host.assistant() !== null;
  }

  /**
   * Catches a thought, while the card on screen stays where it is. It becomes a task at once, or goes into the tray
   * when there is an assistant to ask. `source` is the note it was sent from. False when it could not be saved, so a
   * screen can keep the words.
   */
  async capture(thought: string, source: string | null = null): Promise<boolean> {
    const text = thought.trim();
    if (text === '') {
      this.closeSheet();
      return true;
    }
    return this.assisted ? this.putInTray(text, source) : this.makeTaskNow(text, source);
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
    if (this.state.tray.length === 0 || this.state.sorting) return;
    this.set({ sorting: true });
    // One that is caught meanwhile is last in the tray, and has its turn as well.
    let [next] = this.state.tray;
    while (next !== undefined && (await this.sort(next))) [next] = this.state.tray;
    this.set({ sorting: false });
  }

  private async makeTaskNow(title: string, source: string | null): Promise<boolean> {
    const asked = this.state;
    const created = await this.save(this.create([{ title }], source));
    if (!created) return false;
    this.takeIn(created);
    this.set({ ...closing(asked, this.state), status: this.savedLine(created, asked.run.length === 0) });
    return true;
  }

  /** In the tray a thought is safe, however long the assistant takes over it, so nobody has to wait for that. */
  private async putInTray(text: string, source: string | null): Promise<boolean> {
    const asked = this.state;
    // There each line is a thought of its own.
    const thought = cleanWords(text);
    const isIn = await this.save(this.store.addToTray(thought).then(() => true));
    if (!isIn) return false;
    if (source !== null) this.sources.set(thought, source);
    this.set({ ...closing(asked, this.state), tray: [...this.state.tray, thought], status: STATUS.saved });
    void this.sortTray();
    return true;
  }

  /** Makes tasks of a thought in the tray. False when they could not be saved. */
  private async sort(thought: string): Promise<boolean> {
    const drafts = await this.draftsFrom(thought);
    // An assistant takes a while, and by now the person or another tab may have dealt with the thought.
    const tray = await this.save(this.store.loadTray());
    if (!tray) return false;
    if (tray.includes(thought)) return this.moveOutOfTray(thought, drafts);
    this.set({ tray });
    return true;
  }

  /** The thought leaves the tray only once its tasks are there. False when either could not be saved. */
  private async moveOutOfTray(thought: string, drafts: readonly TaskDraft[]): Promise<boolean> {
    const created = await this.save(this.create(drafts, this.sources.get(thought) ?? null));
    if (!created) return false;
    this.sources.delete(thought);
    const wasEmpty = this.state.run.length === 0;
    this.takeIn(created);
    if (!(await this.dropThought(thought))) return false;
    // Said of the last one that was caught, and only while nothing else was said.
    const { tray, status } = this.state;
    if (tray.length === 0 && status === STATUS.saved) this.set({ status: this.savedLine(created, wasEmpty) });
    return true;
  }

  /**
   * The tasks in one thought. Without an assistant, or when it fails, the thought is a task as written. An assistant's
   * titles are its own words, so what they leave out of the thought stands in the notes.
   */
  private async draftsFrom(thought: string): Promise<TaskDraft[]> {
    const assistant = this.host.assistant();
    const sorted = assistant ? await sortThoughts(assistant, [thought], this.state.today).catch(() => []) : [];
    if (sorted.length === 0) return [{ title: thought }];
    const titles = sorted.map(({ title }) => title);
    return leaveWordsOut(titles, thought) ? sorted.map((draft) => ({ ...draft, body: thought })) : sorted;
  }

  private async create(drafts: readonly TaskDraft[], source: string | null): Promise<Task[]> {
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
