/** Changing the mini tasks of a task. It works for any task and in every phase, and never touches the timer. */

import {
  addMiniTasks,
  findMiniTask,
  moveMiniTask,
  putBackMiniTask,
  removeMiniTask,
  renameMiniTask,
  tickMiniTask,
} from '../core/minitasks.ts';
import { isOpen } from '../core/rank.ts';
import type { MiniTask, Task } from '../core/types.ts';
import type { Inner } from './sessioncore.ts';

/** A mini task that was changed: as it was, where in the note it was, and the task since. */
interface ChangedMini {
  mini: MiniTask;
  place: number;
  after: Task;
}

export class MiniActions {
  private readonly session: Inner;

  constructor(session: Inner) {
    this.session = session;
  }

  /** False when the words could not be saved, so that a screen can keep them in the field. */
  async add(id: string, texts: readonly string[]): Promise<boolean> {
    return (await this.session.changeTask(id, (task) => addMiniTasks(task, texts))) !== null;
  }

  /**
   * Ticks one, or takes the tick off again. There is no reward: the tick is its own. `words` are what
   * the person saw at that place, for a press that is only now being dealt with.
   */
  async tick(id: string, index: number, done: boolean, words?: string): Promise<void> {
    const ticked = await this.change(id, index, (task, place) => tickMiniTask(task, place, done), words);
    if (ticked && done && !ticked.mini.done) this.session.log(`ticked “${ticked.mini.text}” in “${ticked.after.title}”`);
  }

  /** Gives the one that says `from` other words. False when they could not be saved, or the mini task is no longer there. */
  async rename(id: string, index: number, from: string, to: string, isTyping = false): Promise<boolean> {
    return (await this.change(id, index, (task, place) => renameMiniTask(task, place, to), from, isTyping)) !== null;
  }

  async move(id: string, index: number, by: -1 | 1): Promise<void> {
    await this.change(id, index, (task, place) => moveMiniTask(task, place, by));
  }

  /** Takes one off the list, with the remarks written under it. It can be put back with them. */
  async remove(id: string, index: number): Promise<void> {
    const removed = await this.change(id, index, removeMiniTask);
    if (!removed) return;
    const { mini, place, after } = removed;
    const copies = (task: Task) => task.miniTasks.filter(({ text }) => text === mini.text).length;
    this.session.offerUndo({
      line: `“${mini.text}” is off the list`,
      stands: ({ tasks }) => tasks.some((task) => task.id === id && isOpen(task) && copies(task) === copies(after)),
      putBack: async () => (await this.session.changeTask(id, (task) => putBackMiniTask(task, place, mini))) !== null,
    });
  }

  /**
   * Changes the mini task the person saw at this place. The list on screen can be older than the
   * note, so it is found again there by its words; one that is gone changes nothing.
   */
  private async change(
    id: string,
    index: number,
    change: (task: Task, place: number) => Task,
    words = this.session.getState().tasks.find((task) => task.id === id)?.miniTasks[index]?.text,
    isTyping = false,
  ): Promise<ChangedMini | null> {
    if (words === undefined) return null;
    const changeIt = (task: Task) => {
      const place = findMiniTask(task, words, index);
      return place === null ? task : change(task, place);
    };
    const changed = await this.session.changeTask(id, changeIt, isTyping);
    if (!changed) return null;
    const place = findMiniTask(changed.before, words, index) ?? -1;
    const mini = changed.before.miniTasks[place];
    return mini ? { mini, place, after: changed.after } : null;
  }
}
