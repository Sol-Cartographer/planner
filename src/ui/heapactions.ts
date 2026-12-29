/** "Empty your head": everything on somebody's mind in one text, and making tasks of it. */

import { tasksInHeap } from '../ai/heap.ts';
import type { ProviderId } from '../ai/provider.ts';
import { sameTask } from '../core/tasks.ts';
import type { Task } from '../core/types.ts';
import type { HeapWay } from '../settings.ts';
import { HeapText, inLines } from './heaptext.ts';
import { STATUS } from './sessionstate.ts';
import type { Found, Heap } from './sessionstate.ts';
import { ThoughtActions } from './thoughtactions.ts';

const NOTHING_TO_DO = 'Nothing in it needs doing.';
const HAS_FAILED = 'The assistant could not sort it just now. These are your lines as you wrote them.';

/** A task that was added, and what it was made of. */
interface Added {
  task: Task;
  found: Found;
}

export abstract class HeapActions extends ThoughtActions {
  protected readonly unfollowHeap = this.host.heap.follow((text) => this.setHeap({ text }));
  /** The text that the tasks were found in, as long as there is no reason to ask for them again. */
  private sorted: string | null = null;

  /** Opens the sheet. What stands in the field for a thought comes along. */
  openHeap(): void {
    const { heap, draft } = this.host;
    if (draft.text.trim() !== '') {
      this.typeInHeap(inLines([heap.text, draft.text]));
      draft.type('');
    }
    this.openSheet('heap');
  }

  typeInHeap(text: string): void {
    this.host.heap.type(text);
    this.setHeap({ line: '' });
  }

  get heapWay(): HeapWay {
    return this.host.heapWay();
  }

  chooseHeapWay(way: HeapWay): void {
    this.host.saveHeapWay(way);
    // Changes nothing here, but has the keys drawn again.
    this.setHeap({});
  }

  /** Who is asked to sort a heap; null for nobody. */
  get heapReader(): ProviderId | null {
    return this.host.assistant()?.id ?? null;
  }

  /**
   * Finds the tasks in the text, and shows them or adds them at once. Somebody can change the text or close the sheet
   * meanwhile. Lines as they were written are always shown when an assistant was to sort them, because they are not what
   * was asked for.
   */
  async sortHeap(): Promise<void> {
    if (this.state.heap.isBusy) return;
    const { text } = this.host.heap;
    const hasFailed = text !== this.sorted && (await this.findTasks(text));
    const { found } = this.state.heap;
    const isAnyTicked = found.some(({ isTicked }) => isTicked);
    if (found.length === 0) this.setHeap({ line: NOTHING_TO_DO });
    else if (this.heapWay === 'doIt' && !hasFailed && isAnyTicked) await this.addFound();
    else this.setHeap({ isChoosing: true });
  }

  /** Changes a task that was found before it is added. */
  changeFound(place: number, change: Partial<Pick<Found, 'title' | 'isTicked'>>): void {
    const { found, isBusy } = this.state.heap;
    if (!isBusy) this.setHeap({ found: found.map((one, index) => (index === place ? { ...one, ...change } : one)) });
  }

  /** Shows the text again. The tasks are kept as they are for as long as the text is. */
  backToHeap(): void {
    if (!this.state.heap.isBusy) this.setHeap({ isChoosing: false, line: '' });
  }

  /**
   * Adds the tasks that are ticked, one after the other. Each one leaves the text as soon as it is saved, so that whatever
   * goes wrong loses no word and doubles one task at most. Those that could not be saved are shown.
   */
  async addFound(): Promise<void> {
    const { found, isBusy } = this.state.heap;
    if (isBusy) return;
    this.setHeap({ isBusy: true });
    const text = new HeapText(this.host.heap);
    const ticked = found.filter(({ isTicked }) => isTicked);
    const added: Added[] = [];
    for (const one of ticked) {
      const title = one.title.trim() || one.task.title;
      const task = await this.save(this.store.createTask({ ...one.task, title }, this.state.today));
      if (!task) break;
      text.takeOut(one.task);
      added.push({ task, found: one });
    }
    this.sorted = null;
    const isAllSaved = added.length === ticked.length;
    const rest = isAllSaved ? [] : found.filter((one) => !added.some((other) => other.found === one));
    this.setHeap({ isBusy: false, found: rest, isChoosing: !isAllSaved, line: '' });
    if (isAllSaved && this.state.sheet === 'heap') this.closeSheet();
    if (added.length > 0) this.showAdded(added, text);
  }

  /** True when the assistant failed. */
  private async findTasks(text: string): Promise<boolean> {
    this.setHeap({ isBusy: true, line: '' });
    const { tasks, hasFailed } = await tasksInHeap(this.host.assistant(), text, this.state.today);
    this.sorted = hasFailed || tasks.length === 0 ? null : text;
    const found = tasks.map((task) => ({ task, title: task.title, isTicked: true }));
    this.setHeap({ isBusy: false, found, line: hasFailed ? HAS_FAILED : '' });
    return hasFailed;
  }

  /** The card on screen stays. Where there was none, the first one comes. */
  private showAdded(added: readonly Added[], text: HeapText): void {
    const hadCard = this.card !== null;
    const wasEmpty = this.state.run.length === 0;
    this.takeIn(added.map(({ task }) => task));
    if (!hadCard && this.card) this.set({ status: wasEmpty ? STATUS.firstCard : STATUS.next });
    this.set(this.leadingBack(this.interrupted));
    const tasks = added.length === 1 ? '1 task' : `${added.length} tasks`;
    const rest = this.host.heap.text.trim() === '' ? '' : ' The rest is still there.';
    const waiting = new Set(added);
    this.offerUndo({
      line: `${tasks} from what you wrote.${rest}`,
      putBack: () => this.takeAway(waiting, text),
      stands: () => true,
    });
  }

  /**
   * Puts these tasks in the trash, and their words back in the text. One that was changed, renamed or let go since stays as
   * the person left it. False when not all of it could be done just now, and then it goes on from there the next time.
   */
  private async takeAway(waiting: Set<Added>, text: HeapText): Promise<boolean> {
    const { status } = this.state;
    const onScreen = this.card?.task.id;
    for (const one of waiting) {
      const { id } = one.task;
      const note = await this.save(this.readNote(id));
      if (note === undefined) return false;
      if (note !== null && sameTask(note, one.task)) {
        if ((await this.save(this.store.trashTask(id))) === undefined) return false;
        this.forget(id);
        text.putBack(one.found.task);
      }
      waiting.delete(one);
    }
    this.set({ status: this.card?.task.id === onScreen ? status : STATUS.next });
    return true;
  }

  private setHeap(patch: Partial<Heap>): void {
    this.set({ heap: { ...this.state.heap, ...patch } });
  }
}
