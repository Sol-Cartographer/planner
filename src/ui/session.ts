import { sameBlocks } from '../core/blocks.ts';
import { addDays, minuteAt, toDay } from '../core/dates.ts';
import { CALENDAR_DAYS } from '../core/dayplan.ts';
import { currentBlock } from '../core/dayrows.ts';
import { isAvailable } from '../core/rank.ts';
import { openDay } from '../core/rewards.ts';
import { buildRun, runLedBy, withoutCard } from '../core/run.ts';
import { sameTask } from '../core/tasks.ts';
import { isStillToDo } from '../core/timer.ts';
import { DEFAULT_PROGRESS } from '../core/types.ts';
import type { Block, Day, Progress, Task } from '../core/types.ts';
import type { Look } from '../settings.ts';
import { STATUS } from './sessionstate.ts';
import type { Host, Mode, Sheet } from './sessionstate.ts';
import { UNKNOWN_SURROUNDINGS } from './surroundings.ts';
import type { Surroundings } from './surroundings.ts';
import { TidyActions } from './tidyactions.ts';

const CANNOT_READ = 'Part of your planner could not be read just now, so something may be missing here. Open Focus again in a moment.';

export type { TaskEdit } from '../core/tasks.ts';
export type { Slot } from './dayactions.ts';
export type { Asked, Found, Gap, Host, Mode, Phase, PlainSheet, SessionState, Sheet, SubjectSheet, Timer } from './sessionstate.ts';

/**
 * Everything the screens do, in one place: they read `state` and call these methods. Each kind of
 * action has a file of its own. `sessioncore`, `timeractions`, `cardactions`, `finishactions`, `sheetactions`,
 * `thoughtactions`, `heapactions` and `tidyactions` stand one on top of the other, because each uses what is below it:
 * leaving a card gives up its timer, and letting go of a task in a sheet moves the cards. `session.day` and
 * `session.minis` need only the core, so they stand beside them. Here are opening, keeping up with the clock,
 * and keeping up with notes that change outside Focus.
 */
export class FocusSession extends TidyActions {
  private readonly leaving = new Set<() => void>();
  private readonly unfollowRings = this.host.rings?.follow((ringsUnset) => this.set({ ringsUnset }));

  /**
   * Reads everything and builds today's run. It can be called again at any time, and does nothing while
   * a timer runs or its win is on screen, because a new run would pull that out from under the person.
   */
  async open(): Promise<void> {
    if (this.isBusy) return;
    const now = this.host.now();
    const today = toDay(now);
    const lastDay = lastCalendarDay(today);
    let isWhole = true;
    // One note that cannot be read must not keep the whole planner shut.
    const orElse = <T>(reading: Promise<T>, instead: T) =>
      reading.catch(() => {
        isWhole = false;
        return instead;
      });
    const [tasks, tray, appointments, blocks, savedTimer, { progress, returning }] = await Promise.all([
      this.store.loadTasks(),
      orElse(this.store.loadTray(), []),
      orElse(this.store.loadAppointments(today, lastDay), []),
      orElse(this.store.loadBlocks(today, lastDay), []),
      orElse(this.store.loadTimer(), null),
      orElse(this.openIsland(today), { progress: DEFAULT_PROGRESS, returning: false }),
    ]);
    // Start may have been pressed while the notes were being read.
    if (this.isBusy) return;

    const minute = minuteAt(now);
    const timed = tasks.find((task) => task.id === savedTimer?.task && isStillToDo(task, savedTimer));
    const block = timed || !this.state.look.parts.day ? null : currentBlock(blocks, tasks, today, minute);
    const planned = tasks.find((task) => task.id === block?.taskId);
    const run = buildRun(tasks, progress.energy, today);
    const { problem } = this.state;
    // A name that no task here had until now means another task, even if one of them had it earlier.
    for (const { id } of tasks) if (!this.taskById(id)) this.names.renumber(id);
    this.set({
      ready: true,
      isWhole,
      problem: isWhole ? (problem === CANNOT_READ ? null : problem) : CANNOT_READ,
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

    void this.readCalendars();

    if (savedTimer && timed) this.resume(savedTimer, timed);
    // Its task is finished, so it has nothing to return to. When the task is not there at all, its note may still be on its way from another device.
    else if (savedTimer && tasks.some(({ id }) => id === savedTimer.task)) await this.store.takeTimer(savedTimer.session).catch(() => undefined);
    // Thoughts added from outside, by a Shortcut or by hand, become tasks without being asked.
    await this.sortTray();
    await this.lookAtShelves();
  }

  /** Keeps up with the clock, and opens afresh on a new day. */
  async beat(): Promise<void> {
    if (!this.state.ready) return;
    const now = this.host.now();
    if (toDay(now) !== this.state.today) return this.open();
    const minute = minuteAt(now);
    if (minute === this.state.minute) return;
    this.set({ minute });
    // They are fetched again only once what is held of them is old.
    if (this.calendarConnected) void this.readCalendars();
  }

  /** Has a screen act each time the app may be left, and a last time when what this returns is called. */
  onLeaving(act: () => void): () => void {
    this.leaving.add(act);
    return () => {
      this.leaving.delete(act);
      act();
    };
  }

  /** For when the app may end without another word: every screen saves what it holds. */
  leave(): void {
    for (const act of this.leaving) act();
  }

  /** Stops the countdown. The saved timer stays, so the next opening picks it up. */
  close(): void {
    this.stopTicking();
    this.unfollowDraft();
    this.unfollowHeap();
    this.unfollowRings?.();
    this.listeners.clear();
  }

  setMode(mode: Mode): void {
    if (mode === 'day' && !this.state.look.parts.day) return;
    this.set({ mode, atPutAway: false, sheet: null });
    if (mode === 'day') void this.readCalendars();
  }

  /** Opens Full at the tasks that are on no card today. */
  showPutAway(): void {
    this.set({ mode: 'full', atPutAway: true, sheet: null });
  }

  setLook(look: Look): void {
    this.tryLook(look);
    this.host.saveLook(look);
  }

  /**
   * Shows a look without saving it, for a colour that is still being picked. Switching the day off takes the
   * Day screen and its sheets away at once, and leaves the Look sheet open.
   */
  tryLook(look: Look): void {
    const { mode, sheet } = this.state;
    const isDayOff = !look.parts.day;
    this.set({
      look,
      mode: isDayOff && mode === 'day' ? 'calm' : mode,
      ...(isDayOff && isDaySheet(sheet) && { sheet: null }),
    });
  }

  get surroundings(): Surroundings {
    const around = this.host.surroundings?.() ?? UNKNOWN_SURROUNDINGS;
    const { look, showDark } = this.state;
    return look.darkTheme === '' || showDark === null ? around : { ...around, dark: showDark };
  }

  /** Shows a light and dark pair in the light or in the dark, whichever it is outside, until the Look sheet closes. */
  showHalf(dark: boolean): void {
    this.set({ showDark: dark });
  }

  get openSettings(): Host['openSettings'] {
    return this.host.openSettings;
  }

  get aboutReminders(): string | undefined {
    return this.host.aboutReminders?.();
  }

  openTask(id: string): void {
    this.host.openTask(id);
  }

  /** Opens the note a task was sent from. */
  openSource(task: Task): void {
    if (task.source !== null) this.host.openNote?.(task.source);
  }

  /** Has what is planned set to ring, which leads away from the app and back. */
  setRings(): void {
    this.host.rings?.runShortcut();
  }

  get calendarConnected(): boolean {
    return this.host.calendarConnected();
  }

  connectCalendar(): void {
    this.host.connectCalendar();
  }

  /** For a task's note that was made, changed or deleted outside Focus. It is read again, so that which of these it was need not be told. */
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

  /** The note was renamed: its task keeps its card, its running timer and its blocks. */
  async noteRenamed(from: string, to: string): Promise<void> {
    if (from !== to && this.taskById(from)) {
      this.names.renamed(from, to);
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
    // One that cannot be read just now leaves the screen as it is, and so does what Focus has written there itself.
    const read = await reading.catch(() => null);
    if (!read) return;
    const [appointments, blocks] = read;
    const isSame = sameBlocks(blocks, this.state.blocks) && JSON.stringify(appointments) === JSON.stringify(this.state.appointments);
    if (!isSame) this.set({ appointments, blocks });
  }

  /** Asks the connected calendars again, for when others were connected meanwhile. */
  async readCalendars(): Promise<void> {
    const { today } = this.state;
    const { outside, unread } = await this.host.outside(today, lastCalendarDay(today));
    this.set({ outside, unreadCalendars: unread });
  }

  /** Whether a timer runs or its win is on screen. Such a session does not open afresh. */
  get isBusy(): boolean {
    return this.state.phase === 'running' || this.state.phase === 'won';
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

function isDaySheet(sheet: Sheet | null): boolean {
  return sheet === 'plan' || sheet === 'gap' || sheet === 'block';
}

function lastCalendarDay(today: Day): Day {
  return addDays(today, CALENDAR_DAYS - 1);
}
