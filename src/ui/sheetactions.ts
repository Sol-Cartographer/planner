/** Sheets and what they do to a task. */

import { toCard, withoutCard } from '../core/run.ts';
import { editTask } from '../core/tasks.ts';
import type { TaskEdit } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';
import { CardActions } from './cardactions.ts';
import { STATUS } from './sessionstate.ts';
import type { PlainSheet, SessionState, SubjectSheet } from './sessionstate.ts';

export abstract class SheetActions extends CardActions {
  /** The task the open sheet is about, as its note last said it. */
  get subject(): Task | null {
    return this.state.subject === null ? null : this.taskById(this.state.subject);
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

  /**
   * Saves what was changed on the edit sheet, `shown` being the task as the sheet last saved it, under the name it has
   * now, and `opened` as it was when that opened. The card shows and says it once the person is done typing. False when it
   * could not be saved.
   */
  async edit(shown: Task, changes: TaskEdit, opened = shown, isTyping = false): Promise<boolean> {
    const changed = await this.changeTask(shown.id, (task) => editTask(task, shown, changes, opened), isTyping);
    if (!changed) return false;
    if (isTyping) return true;
    const { id } = changed.after;
    // Drawn anew, so that a step "I'm stuck" made smaller gives way to the one on the sheet.
    const run = this.state.run.map((card) => (card.task.id === id ? toCard(card.task, card.role) : card));
    this.set({ run, ...(this.card?.task.id === id && { status: STATUS.edited }) });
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

  /** Puts a task and its card back where they were `before`. A card whose place has gone by comes next. */
  private bringBack(task: Task, before: SessionState): void {
    const { tasks, run, position } = this.state;
    // The app may have told of the note already, and then the task has joined as a new one would.
    const others = tasks.filter((other) => other.id !== task.id);
    const place = before.run.findIndex((card, index) => index >= before.position && card.task.id === task.id);
    const card = before.run[place];
    this.set({
      tasks: insertedAt(others, task, before.tasks.indexOf(task)),
      run: card ? insertedAt(withoutCard(run, position, task.id), card, Math.max(place, position)) : run,
      status: STATUS.next,
    });
  }
}

function insertedAt<T>(list: readonly T[], item: T, place: number): T[] {
  return [...list.slice(0, place), item, ...list.slice(place)];
}
