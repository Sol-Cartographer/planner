/** Sheets and what they do to a task, and catching thoughts. */

import { sortThoughts } from '../ai/assistant.ts';
import { isOpen } from '../core/rank.ts';
import { toCard, withoutCard } from '../core/run.ts';
import { editTask } from '../core/tasks.ts';
import type { TaskEdit } from '../core/tasks.ts';
import type { RunCard, Task, TaskDraft } from '../core/types.ts';
import { CardActions } from './cardactions.ts';
import { STATUS } from './sessionstate.ts';
import type { PlainSheet, SessionState, SubjectSheet } from './sessionstate.ts';

export abstract class SheetActions extends CardActions {
  /** The task the open sheet is about, as its note last said it. */
  get subject(): Task | null {
    return this.state.subject === null ? null : this.taskById(this.state.subject);
  }

  /** Whether sorting the tray gives thoughts a first step and a length, or makes each a task as written. */
  get assisted(): boolean {
    return this.host.assistant() !== null;
  }

  openSheet(sheet: PlainSheet): void {
    this.set({ sheet, problem: null });
  }

  /** For a key that stays on screen beside its own panel: pressed again, it closes the panel. */
  toggleSheet(sheet: PlainSheet): void {
    if (this.state.sheet === sheet) this.closeSheet();
    else this.openSheet(sheet);
  }

  /** Opens a sheet about any task, read again from its note first. */
  async openAbout(sheet: SubjectSheet, id: string): Promise<void> {
    // When the note cannot be read just now, the sheet opens with what is known of it.
    await this.readNote(id).catch(() => undefined);
    if (this.taskById(id)) this.set({ sheet, subject: id, problem: null });
  }

  closeSheet(): void {
    this.set({ sheet: null });
  }

  /** Saves what was changed on the edit sheet, `shown` being the task as the sheet opened with it. False when it could not be saved. */
  async edit(shown: Task, changes: TaskEdit): Promise<boolean> {
    if (editTask(shown, shown, changes) === shown) return true;
    if (!(await this.changeTask(shown.id, (task) => editTask(task, shown, changes)))) return false;
    // Drawn anew, so that a step "I'm stuck" made smaller gives way to the one on the sheet.
    const run = this.state.run.map((card) => (card.task.id === shown.id ? toCard(card.task, card.role) : card));
    this.set({ run, ...(this.card?.task.id === shown.id && { status: STATUS.edited }) });
    return true;
  }

  /** For something no longer needed: its note goes to the trash and its card leaves. Both can come back. */
  async letGo(id: string): Promise<void> {
    const before = this.state;
    const task = this.taskById(id);
    if (!task) return;
    const putNoteBack = await this.save(this.store.trashTask(id));
    if (putNoteBack === undefined) return;
    this.forget(id);
    if (putNoteBack === null) return;

    const putBack = async () => {
      const isBack = await this.save(putNoteBack().then(() => true));
      if (isBack) this.bringBack(task, before);
      return isBack === true;
    };
    const stands = (state: SessionState) => !state.tasks.some((other) => other.id === id);
    this.set({ status: STATUS.letGo });
    this.offerUndo({ line: `“${task.title}” is in the trash`, putBack, stands });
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
    const wasEmpty = this.state.run.length === 0;
    const drafts = await this.draftsFrom(text);
    const created = await this.save(this.create(drafts, source));
    if (!created) return false;
    this.takeIn(created);
    this.set({ sheet: null, status: this.savedLine(created, wasEmpty) });
    return true;
  }

  /** Turns one thought from the tray into a task as it stands. */
  async makeTask(thought: string): Promise<void> {
    const created = await this.save(this.create([{ title: thought }]));
    if (!created) return;
    await this.dropThought(thought);
    this.takeIn(created);
  }

  async dropThought(thought: string): Promise<void> {
    await this.store.removeFromTray(thought);
    const index = this.state.tray.indexOf(thought);
    this.set({ tray: this.state.tray.filter((_, place) => place !== index) });
  }

  /** Turns the whole tray into tasks. When the assistant fails, the thoughts stay and the person is told why. */
  async sortTray(): Promise<void> {
    const { tray: thoughts, sorting, today } = this.state;
    if (thoughts.length === 0 || sorting) return;

    this.set({ sorting: true, problem: null });
    try {
      const assistant = this.host.assistant();
      const drafts = assistant ? await sortThoughts(assistant, thoughts, today) : thoughts.map((title) => ({ title }));
      const created = await this.save(this.create(drafts));
      // The tray is cleared only once there are tasks, so a thought is never lost.
      if (!created || created.length === 0) return;
      for (const thought of thoughts) await this.dropThought(thought);
      this.takeIn(created);
    } catch (error) {
      this.set({ problem: error instanceof Error ? error.message : 'Sorting did not work this time.' });
    } finally {
      this.set({ sorting: false });
    }
  }

  /** Puts a task and its card back where they were `before`. A card whose place has gone by comes next. */
  private bringBack(task: Task, before: SessionState): void {
    const { tasks, run, position, phase } = this.state;
    // The app may have told of the note already, and then the task has joined as a new one would.
    const others = tasks.filter((other) => other.id !== task.id);
    const place = before.run.findIndex((card, index) => index >= before.position && card.task.id === task.id);
    const card = before.run[place];
    const firstOpen = phase === 'card' ? position : position + 1;
    this.set({
      tasks: insertedAt(others, task, before.tasks.indexOf(task)),
      run: card ? insertedAt(withoutCard(run, position, task.id), card, Math.max(place, firstOpen)) : run,
      status: STATUS.next,
    });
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
    const { run, tasks } = this.state;
    const isNew = (card: RunCard | null) => created.some((task) => task.id === card?.task.id);
    if (wasEmpty && isNew(this.card)) return STATUS.firstCard;
    if (run.some(isNew)) return STATUS.savedToday;
    const inRun = new Set(run.map((card) => card.task.id));
    const putAway = tasks.filter((task) => isOpen(task) && task.waitingOn === null && !inRun.has(task.id));
    return `Saved. ${putAway.length} put away.`;
  }
}

function insertedAt<T>(list: readonly T[], item: T, place: number): T[] {
  return [...list.slice(0, place), item, ...list.slice(place)];
}
