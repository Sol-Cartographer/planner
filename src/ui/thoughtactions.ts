/** Catching thoughts, and making tasks of them. */

import { sortThoughts } from '../ai/assistant.ts';
import { leaveWordsOut } from '../core/capture.ts';
import { cleanWords } from '../core/minitasks.ts';
import { isDoneOn } from '../core/rank.ts';
import { timerStanding } from '../core/timer.ts';
import type { RunCard, Task, TaskDraft } from '../core/types.ts';
import type { Look } from '../settings.ts';
import type { Store } from '../store/store.ts';
import { STATUS, closing } from './sessionstate.ts';
import type { Host, SessionState } from './sessionstate.ts';
import { SheetActions } from './sheetactions.ts';

/** Where a thought came from. */
interface Origin {
  /** The note it was sent from. */
  source: string | null;
  /** The stretch of work it came in the middle of. */
  stretch: string | null;
}

export abstract class ThoughtActions extends SheetActions {
  /** Where the thoughts in the tray came from, because the tray itself holds only their words. */
  private readonly origins = new Map<string, Origin>();
  /** The stretch of work that each task was caught in the middle of, by `keyOf`. */
  private readonly caught = new Map<number, string>();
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
    const origin = { source, stretch: this.interrupted };
    return this.assisted ? this.putInTray(text, origin) : this.makeTaskNow(text, origin);
  }

  /** The tasks that were caught on the way to the win on screen and are still to do. Nothing on any other screen. */
  get caughtOnTheWay(): Task[] {
    const { phase, tasks, today } = this.state;
    if (phase !== 'won') return [];
    return tasks.filter((task) => this.caught.get(this.keyOf(task.id)) === this.stretch && !isDoneOn(task, today));
  }

  /** Turns one thought from the tray into a task as it stands. */
  async makeTask(thought: string): Promise<void> {
    await this.takeFromTray(thought, [{ title: thought }]);
  }

  async dropThought(thought: string): Promise<void> {
    await this.takeFromTray(thought, []);
  }

  /** For thoughts that were added to the tray from outside while Focus was open. One that cannot be read now waits for the next opening. */
  async readTray(): Promise<void> {
    const tray = await this.store.loadTray().catch(() => null);
    if (!tray) return;
    const stretch = this.interrupted;
    const added = tray.filter((thought) => !this.state.tray.includes(thought));
    for (const thought of added) this.origins.set(thought, { source: null, stretch });
    this.set({ tray, ...(added.length > 0 && this.leadingBack(stretch)) });
  }

  /** Turns the whole tray into tasks, one thought after the other, so that whatever goes wrong loses none and doubles one at most. */
  async sortTray(): Promise<void> {
    if (this.state.tray.length === 0 || this.state.sorting) return;
    this.set({ sorting: true });
    // One that is caught meanwhile is last in the tray, and has its turn as well.
    for (let [next] = this.state.tray; next !== undefined; [next] = this.state.tray) {
      const drafts = await this.draftsFrom(next);
      if (!(await this.takeFromTray(next, drafts))) break;
    }
    this.set({ sorting: false });
  }

  /**
   * The stretch of work that a thought comes in the middle of now, or null. The clock says so and not the screen, because
   * one that nobody watched can be over long before that is seen.
   */
  protected get interrupted(): string | null {
    const { running } = this;
    return running && timerStanding(running, this.host.now()) === 'running' ? running.session : null;
  }

  /** Has the line over the step lead back to it, for a thought that came in the middle of it and is kept now. */
  protected leadingBack(stretch: string | null): Partial<SessionState> {
    return stretch === null ? {} : { thoughtsKept: this.state.thoughtsKept + 1 };
  }

  private async makeTaskNow(title: string, { source, stretch }: Origin): Promise<boolean> {
    const asked = this.state;
    const created = await this.save(this.store.createTask({ title, source }, asked.today));
    if (!created) return false;
    this.takeInCaught([created], stretch);
    this.set({
      ...closing(asked, this.state),
      status: this.savedLine([created], asked.run.length === 0),
      ...this.leadingBack(stretch),
    });
    return true;
  }

  /** In the tray a thought is safe, however long the assistant takes over it, so nobody has to wait for that. */
  private async putInTray(text: string, origin: Origin): Promise<boolean> {
    const asked = this.state;
    // There each line is a thought of its own.
    const thought = cleanWords(text);
    const isIn = await this.save(this.store.addToTray(thought).then(() => true));
    if (!isIn) return false;
    this.origins.set(thought, origin);
    this.set({
      ...closing(asked, this.state),
      tray: [...this.state.tray, thought],
      status: STATUS.saved,
      ...this.leadingBack(origin.stretch),
    });
    void this.sortTray();
    return true;
  }

  /** Takes a thought out of the tray, with a task made of each draft. False when that could not be saved. */
  private async takeFromTray(thought: string, drafts: readonly TaskDraft[]): Promise<boolean> {
    const { run, today } = this.state;
    const { source, stretch } = this.origins.get(thought) ?? { source: null, stretch: null };
    const created = await this.save(this.store.takeFromTray(thought, drafts.map((draft) => ({ ...draft, source })), today));
    if (!created) return false;
    this.origins.delete(thought);
    const index = this.state.tray.indexOf(thought);
    this.set({ tray: this.state.tray.filter((_, place) => place !== index) });
    // It was dropped, or the person or another tab has dealt with it meanwhile.
    if (created.length === 0) return true;
    this.takeInCaught(created, stretch);
    // Said of the last one that was caught, and only while nothing else was said.
    const { tray, status } = this.state;
    if (tray.length === 0 && status === STATUS.saved) this.set({ status: this.savedLine(created, run.length === 0) });
    return true;
  }

  private takeInCaught(created: readonly Task[], stretch: string | null): void {
    this.takeIn(created);
    if (stretch !== null) for (const { id } of created) this.caught.set(this.keyOf(id), stretch);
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

  /** Where a caught thought went. An emptied run is built anew from everything, so its first card can be an older task. */
  private savedLine(created: readonly Task[], wasEmpty: boolean): string {
    const isNew = (card: RunCard | null) => created.some((task) => task.id === card?.task.id);
    if (wasEmpty && isNew(this.card)) return STATUS.firstCard;
    return this.state.run.some(isNew) ? STATUS.savedToday : STATUS.savedAway;
  }
}
