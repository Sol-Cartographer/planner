import { addDays, minuteAt, toDay } from '../core/dates.ts';
import { CALENDAR_DAYS, currentBlock } from '../core/dayplan.ts';
import { isAvailable, isOpen } from '../core/rank.ts';
import { openDay } from '../core/rewards.ts';
import { buildRun, runLedBy, withoutCard } from '../core/run.ts';
import { sameTask } from '../core/tasks.ts';
import type { Block, Day, Progress, Task } from '../core/types.ts';
import type { Look } from '../settings.ts';
import { STATUS } from './sessionstate.ts';
import type { Mode } from './sessionstate.ts';
import { TidyActions } from './tidyactions.ts';

export type { TaskEdit } from '../core/tasks.ts';
export type { Slot } from './dayactions.ts';
export type { Asked, Gap, Host, Mode, Phase, PlainSheet, SessionState, Sheet, SubjectSheet, Timer } from './sessionstate.ts';

/**
 * Everything the screens do, in one place: they read `state` and call these methods. Each kind of
 * action has a file of its own, one on top of the other: `sessioncore`, `timeractions`,
 * `cardactions`, `sheetactions`, `tidyactions`; and beside them `session.day` and `session.minis`.
 * Here are opening, keeping up with the clock, and keeping up with notes that change outside Focus.
 */
export class FocusSession extends TidyActions {
  /**
   * Reads everything and builds today's run. Safe to call again, except while a timer runs: then it
   * does nothing, because a new run would pull the card out from under the person.
   */
  async open(): Promise<void> {
    if (this.state.phase === 'running') return;
    const now = this.host.now();
    const today = toDay(now);
    const lastDay = lastCalendarDay(today);
    const [tasks, tray, appointments, blocks, savedTimer, { progress, returning }] = await Promise.all([
      this.store.loadTasks(),
      this.store.loadTray(),
      this.store.loadAppointments(today, lastDay),
      this.store.loadBlocks(today, lastDay),
      this.store.loadTimer(),
      this.openIsland(today),
    ]);
    // Start may have been pressed while the notes were being read.
    if (this.getState().phase === 'running') return;

    const minute = minuteAt(now);
    const timed = tasks.find((task) => task.id === savedTimer?.task && isOpen(task));
    const block = timed ? null : currentBlock(blocks, tasks, today, minute);
    const planned = tasks.find((task) => task.id === block?.taskId);
    const run = buildRun(tasks, progress.energy, today);
    this.set({
      ready: true,
      today,
      minute,
      tasks,
      tray,
      appointments,
      blocks,
      dayShown: today,
      dayLine: '',
      progress,
      run: planned ? runLedBy(run, planned) : run,
      position: 0,
      phase: 'card',
      timer: null,
      asked: null,
      status: returning ? STATUS.returning : planned ? STATUS.planned : STATUS.first,
      undoLine: null,
      tidyOffer: null,
    });
    this.log(`opened · layout ${this.state.look.layout}`);

    // A timer whose task is gone or finished has nothing to return to, and is forgotten without a word.
    if (savedTimer && timed) this.resume(savedTimer, timed);
    else if (savedTimer) await this.store.clearTimer();
    // Thoughts added from outside, by a Shortcut or by hand, become tasks without being asked.
    if (tray.length > 0) await this.sortTray();
    await this.lookAtShelves();
    void this.readCalendars();
  }

  /** Keeps up with the clock, and opens afresh on a new day. */
  async beat(): Promise<void> {
    if (!this.state.ready) return;
    const now = this.host.now();
    if (toDay(now) !== this.state.today) return this.open();
    const minute = minuteAt(now);
    if (minute !== this.state.minute) this.set({ minute });
  }

  /** Stops the countdown. The saved timer stays, so the next opening picks it up. */
  close(): void {
    this.stopTicking();
    this.listeners.clear();
  }

  setMode(mode: Mode): void {
    this.set({ mode, sheet: null });
    if (mode === 'day') void this.readCalendars();
  }

  setLook(look: Look): void {
    this.set({ look });
    this.host.saveLook(look);
  }

  openTask(id: string): void {
    this.host.openTask(id);
  }

  /** Opens the note a task was sent from. */
  openSource(task: Task): void {
    if (task.source !== null) this.host.openNote(task.source);
  }

  /** For a task's note that was changed or made outside Focus. */
  async noteChanged(id: string): Promise<void> {
    const held = this.taskById(id);
    const said = await this.readNote(id).catch(() => null);
    if (!held || !said || sameTask(held, said) || isAvailable(said, this.state.today)) return;

    // Finished or put away in the note, so its card need not wait any longer.
    const { run, position, phase } = this.state;
    const left = withoutCard(run, position, id);
    if (phase !== 'card' || left.length === run.length) return;
    const wasOnScreen = this.card?.task.id === id;
    this.set({ run: left, ...(wasOnScreen && left[position] && { status: STATUS.next }) });
  }

  /** For a note that is said to be gone. It is looked for first, since a file that is only replaced goes for a moment too. */
  noteGone(id: string): Promise<void> {
    return this.noteChanged(id);
  }

  /** The note was renamed: its task keeps its card, its running timer and its blocks. */
  async noteRenamed(from: string, to: string): Promise<void> {
    if (from !== to && this.taskById(from)) {
      const { tasks, run, blocks, blockOpen, subject } = this.state;
      const moved = (block: Block) => (block.taskId === from ? { ...block, taskId: to } : block);
      this.set({
        tasks: tasks.map((task) => (task.id === from ? { ...task, id: to } : task)),
        run: run.map((card) => (card.task.id === from ? { ...card, task: { ...card.task, id: to } } : card)),
        blocks: blocks.map(moved),
        blockOpen: blockOpen && moved(blockOpen),
        subject: subject === from ? to : subject,
      });
      this.retargetTimer(from, to);
    }
    await this.noteChanged(to);
  }

  /** For a plan or a list of appointments that was changed outside Focus. */
  async planChanged(): Promise<void> {
    const { today } = this.state;
    const lastDay = lastCalendarDay(today);
    const reading = Promise.all([this.store.loadAppointments(today, lastDay), this.store.loadBlocks(today, lastDay)]);
    // One that cannot be read just now leaves the screen as it is.
    const read = await reading.catch(() => null);
    if (read) this.set({ appointments: read[0], blocks: read[1] });
  }

  private async readCalendars(): Promise<void> {
    const { today } = this.state;
    const { outside, unread } = await this.host.outside(today, lastCalendarDay(today));
    this.set({ outside, unreadCalendars: unread });
  }

  /** The island as today finds it. When it cannot be written, the planner opens all the same. */
  private async openIsland(today: Day): Promise<{ progress: Progress; returning: boolean }> {
    let returning = false;
    const progress = await this.save(
      this.store.changeProgress((saved) => {
        const opened = openDay(saved, today);
        returning = opened.returning;
        return opened.progress;
      }),
    );
    return progress ? { progress, returning } : openDay(await this.store.loadProgress(), today);
  }
}

function lastCalendarDay(today: Day): Day {
  return addDays(today, CALENDAR_DAYS - 1);
}
