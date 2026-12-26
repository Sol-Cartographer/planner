/** The day: time set aside for tasks, and the person's own appointments. */

import { minuteOfDay } from '../core/alerts.ts';
import { isAhead, nextBlock, sameBlock, sameBlocks } from '../core/blocks.ts';
import { shortDate, whenWords } from '../core/dates.ts';
import { MINUTES_PER_DAY, blockMinutes, hasRoomAt, planItem, suggestedStarts, timeOf } from '../core/dayplan.ts';
import { dayRows } from '../core/dayrows.ts';
import type { PlanItem } from '../core/dayplan.ts';
import type { DayInput, DayRow } from '../core/dayrows.ts';
import { layOut, layOutAgain, needsLayingOut } from '../core/layout.ts';
import type { LaidDay } from '../core/layout.ts';
import { isAvailable, rankTasks } from '../core/rank.ts';
import { RUN_SIZE } from '../core/run.ts';
import { cleanMinutes } from '../core/tasks.ts';
import type { Appointment, Block, Day, Task } from '../core/types.ts';
import type { Inner } from './sessioncore.ts';
import { closing } from './sessionstate.ts';
import type { Gap, SessionState } from './sessionstate.ts';

const NUMBERS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** What time is set aside, `time` being `HH:MM`. */
export interface Slot {
  day: Day;
  time: string;
  minutes: number;
}

/** One day's blocks right before a change and right after it, as the plan had them. */
interface ChangedDay {
  before: Block[];
  after: Block[];
}

export class DayActions {
  private readonly session: Inner;

  constructor(session: Inner) {
    this.session = session;
  }

  private get state(): SessionState {
    return this.session.getState();
  }

  show(day: Day): void {
    this.session.set({ dayShown: day, dayLine: '' });
  }

  /** Everything on a day in the order it comes, with the free time between. */
  rows(day: Day = this.state.dayShown): DayRow[] {
    return dayRows(this.input(day));
  }

  /** When something this long could start, as `HH:MM`. A block that is being moved leaves its own time free. */
  starts(day: Day, minutes: number, except?: Block): string[] {
    const others = this.state.blocks.filter((block) => !except || !sameBlock(block, except));
    const free = dayRows({ ...this.input(day), blocks: others }).filter((row) => row.kind === 'free');
    return suggestedStarts(minutes, free).map(timeOf);
  }

  /** Whether the free time of that day has room for all of it. */
  hasRoom({ day, time, minutes }: Slot): boolean {
    const start = minuteOfDay(time);
    return start !== null && hasRoomAt(start, minutes, this.rows(day).filter((row) => row.kind === 'free'));
  }

  /** The first block of a task that is not over yet. */
  nextBlock(taskId: string): Block | null {
    const { blocks, today, minute } = this.state;
    return nextBlock(blocks, taskId, today, minute);
  }

  openBlock(block: Block): void {
    this.session.set({ sheet: 'block', blockOpen: block, problem: null });
  }

  openGap(gap: Gap): void {
    this.session.set({ sheet: 'gap', gap, problem: null });
  }

  /** Sets time aside for a task. False when the time is no time of day, the task is not known, or it could not be saved. */
  async plan(taskId: string, { day, time, minutes }: Slot): Promise<boolean> {
    const asked = this.state;
    const task = this.taskById(taskId);
    const start = minuteOfDay(time);
    if (!task || start === null) return false;
    // A task put away past that day would have no line on it, and the plan would seem lost.
    if (task.reviewOn !== null && task.reviewOn > day) {
      const isBack = await this.session.changeTask(taskId, (now) => ({ ...now, reviewOn: day }));
      if (!isBack) return false;
    }
    const block = { day, time: timeOf(start), minutes: cleanMinutes(minutes) ?? blockMinutes(task), taskId };
    if (!(await this.putIn(block))) return false;
    this.session.set({ ...closing(asked, this.state) });
    this.sayPlanned(block);
    return true;
  }

  /** Moves a block or gives it another length, while one still chooses. False when it could not be saved, or it is no longer in the plan. */
  async moveBlock(block: Block, { day, time, minutes }: Slot): Promise<boolean> {
    const start = minuteOfDay(time);
    if (start === null) return false;
    const moved = { ...block, day, time: timeOf(start), minutes: cleanMinutes(minutes) ?? block.minutes };
    const isIt = (other: Block) => sameBlock(other, block);
    const staysOnDay = day === block.day;

    // On its own day it changes in its place, so that words written beside it in the plan stay with it.
    const inPlace = (other: Block) => (staysOnDay && isIt(other) ? moved : other);
    const planned = await this.changeDay(block.day, (blocks) => blocks.map(inPlace), true);
    if (!planned?.before.some(isIt)) return false;
    // Put in there before it is taken out here, so that a failure half-way leaves it twice and never nowhere.
    return staysOnDay || ((await this.putIn(moved, true)) !== null && (await this.takeOut(block, true)) !== null);
  }

  async removeBlock(block: Block): Promise<void> {
    const asked = this.state;
    const changed = await this.takeOut(block);
    if (!changed) return;
    this.session.set({ ...closing(asked, this.state), dayLine: '' });
    const wasThere = changed.before.length > changed.after.length;
    if (!wasThere) return;

    const ofTask = ({ blocks }: SessionState) => blocks.filter(({ taskId }) => taskId === block.taskId);
    const left = ofTask(this.state);
    this.session.offerUndo({
      line: `“${this.titleOf(block)}” is off the plan`,
      stands: (state) => sameBlocks(ofTask(state), left),
      putBack: async () => (await this.putIn(block)) !== null,
    });
  }

  /** Whether Focus can plan the day shown: nothing is planned on it, some of it is free, and there is something to plan. */
  get canPlanForMe(): boolean {
    const rows = this.rows();
    return rows.some((row) => row.kind === 'free') && !rows.some((row) => row.kind === 'block') && this.itemsForMe().length > 0;
  }

  async planForMe(): Promise<void> {
    if (!this.canPlanForMe) return;
    const items = this.itemsForMe();
    const laid = await this.changeWholeDay(this.state.dayShown, (input) => layOut(input, items));
    laid?.placed.forEach((block) => this.logPlanned(block));
  }

  /** Whether the rest of today can be laid out again: a block went by untouched, or one still ahead overlaps something. */
  get canPlanAgain(): boolean {
    const { dayShown, today } = this.state;
    return dayShown === today && needsLayingOut(this.rows());
  }

  async planAgain(): Promise<void> {
    if (!this.canPlanAgain) return;
    const { today } = this.state;
    const laid = await this.changeWholeDay(today, layOutAgain);
    if (!laid) return;

    const ofToday = ({ blocks }: SessionState) => blocks.filter(({ day }) => day === today);
    const left = ofToday(this.state);
    const isPlaced = (block: Block) => laid.placed.some((placed) => sameBlock(placed, block));
    const asBefore = (blocks: Block[]) => [...blocks.filter((block) => !isPlaced(block)), ...laid.replaced];
    this.session.offerUndo({
      line: 'The day is laid out again from now',
      stands: (state) => sameBlocks(ofToday(state), left),
      putBack: async () => (await this.changeDay(today, asBefore)) !== null,
    });
  }

  /** Adds an appointment. False when the time is no time of day, it has no name, or it could not be saved. */
  async addAppointment({ day, time, title, minutes }: Appointment): Promise<boolean> {
    const start = minuteOfDay(time);
    if (start === null || title.trim() === '') return false;
    const appointment = { day, time: timeOf(start), title: title.trim(), minutes };
    const isAdded = await this.session.save(this.session.store.addAppointment(appointment).then(() => true));
    if (!isAdded) return false;
    this.session.set({ appointments: [...this.state.appointments, appointment], dayLine: '' });
    return true;
  }

  /** Takes one of the person's own appointments off. A connected calendar is only read, so nothing of it can be removed. */
  async removeAppointment(appointment: Appointment): Promise<void> {
    const copies = ({ appointments }: SessionState) => appointments.filter((other) => sameAppointment(other, appointment));
    const [own] = copies(this.state);
    if (!own) return;
    const isRemoved = await this.session.save(this.session.store.removeAppointment(own).then(() => true));
    if (!isRemoved) return;

    this.session.set({ appointments: this.state.appointments.filter((other) => other !== own), dayLine: '' });
    const left = copies(this.state).length;
    this.session.offerUndo({
      line: `“${own.title}” is off the day`,
      stands: (state) => copies(state).length === left,
      putBack: () => this.addAppointment(own),
    });
  }

  /**
   * Frees the time set aside for a task that is finished, up to the day it is back, and gives back the blocks that went. One
   * that has begun stays, because it was worked.
   */
  async dropAhead(task: Task): Promise<Block[]> {
    const { blocks, today, minute } = this.state;
    const isDropped = (block: Block) => block.taskId === task.id && isAhead(block, today, minute) && !isAvailable(task, block.day);
    const dropped: Block[] = [];
    for (const day of new Set(blocks.filter(isDropped).map((block) => block.day))) {
      const changed = await this.changeDay(day, (planned) => planned.filter((block) => !isDropped(block)));
      dropped.push(...(changed?.before.filter(isDropped) ?? []));
    }
    return dropped;
  }

  /** Sets the time aside again that `dropAhead` freed. */
  async giveBack(blocks: readonly Block[]): Promise<void> {
    for (const block of blocks) await this.putIn(block);
  }

  private input(day: Day): DayInput {
    const { appointments, outside, blocks, tasks, today, minute } = this.state;
    const hours = this.session.host.planHours();
    const from = minuteOfDay(hours.from) ?? 0;
    const until = minuteOfDay(hours.until) ?? MINUTES_PER_DAY;
    return {
      day,
      appointments,
      outside: outside.appointments,
      blocks,
      tasks,
      from,
      // A hard stop after midnight leaves the whole evening.
      until: until > from ? until : MINUTES_PER_DAY,
      now: day === today ? minute : null,
    };
  }

  /** What Focus would plan: the rest of today's run, or on another day the first tasks that have no time set aside yet. */
  private itemsForMe(): PlanItem[] {
    const { dayShown, today, run, position, tasks } = this.state;
    if (dayShown === today) {
      const cards = run.slice(position).filter((card) => isAvailable(card.task, today));
      return cards.map((card) => planItem(card.task));
    }
    const unplanned = rankTasks(tasks, dayShown).filter((task) => this.nextBlock(task.id) === null);
    return unplanned.slice(0, RUN_SIZE.normal).map(planItem);
  }

  /** Lays a day out from its blocks as the plan has them at that moment, and says what did not fit. */
  private async changeWholeDay(day: Day, layItOut: (input: DayInput) => LaidDay): Promise<LaidDay | null> {
    const input = this.input(day);
    const changed = await this.changeDay(day, (blocks) => layItOut({ ...input, blocks }).blocks);
    if (!changed) return null;
    const laid = layItOut({ ...input, blocks: changed.before });
    this.session.set({ dayLine: leftOverLine(laid, whenWords(day, this.state.today)) });
    return laid;
  }

  private putIn(block: Block, isTyping = false): Promise<ChangedDay | null> {
    // A second press on the same key plans nothing twice.
    const withIt = (blocks: Block[]) => (blocks.some((other) => sameBlock(other, block)) ? blocks : [...blocks, block]);
    return this.changeDay(block.day, withIt, isTyping);
  }

  private takeOut(block: Block, isTyping = false): Promise<ChangedDay | null> {
    return this.changeDay(block.day, (blocks) => blocks.filter((other) => !sameBlock(other, block)), isTyping);
  }

  private async changeDay(day: Day, change: (blocks: Block[]) => readonly Block[], isTyping = false): Promise<ChangedDay | null> {
    let before: Block[] | null = null;
    const saving = this.session.store.changeBlocks(day, this.state.today, (blocks) => change((before = blocks)));
    const after = await this.session.save(saving);
    if (!before || !after) return null;
    const blocks = [...this.state.blocks.filter((block) => block.day !== day), ...after];
    if (isTyping) this.session.setUntold({ blocks });
    else this.session.set({ blocks });
    return { before, after };
  }

  /** Says when something is planned: on the Day screen, and over the card when the card asked. */
  sayPlanned(block: Block): void {
    const { today, mode, run, position } = this.state;
    const when = block.day === today ? block.time : `${block.time} ${whenWords(block.day, today)}`;
    const line = `Planned for ${when}`;
    const cardAsked = mode === 'calm' && run[position]?.task.id === block.taskId;
    this.session.set({ dayLine: line, ...(cardAsked && { status: line }) });
    this.logPlanned(block);
  }

  private logPlanned(block: Block): void {
    const date = block.day === this.state.today ? '' : ` on ${shortDate(block.day)}`;
    this.session.log(`planned “${this.titleOf(block)}” for ${block.time}${date}`);
  }

  /** The title of a block's task, or its name in the plan when the task is not known. */
  private titleOf({ taskId }: Block): string {
    return this.taskById(taskId)?.title ?? taskId;
  }

  private taskById(id: string): Task | undefined {
    return this.state.tasks.find((task) => task.id === id);
  }
}

function sameAppointment(one: Appointment, other: Appointment): boolean {
  return one.day === other.day && one.time === other.time && one.title === other.title && one.minutes === other.minutes;
}

/** What is said, once, about tasks that found no room. */
function leftOverLine({ placed, unplaced }: LaidDay, when: string): string {
  const count = unplaced.length;
  if (count === 0) return '';
  if (placed.length === 0) return `Nothing more fits ${when}. It all stays on your list.`;
  if (count === 1) return `One did not fit ${when}. It stays on your list.`;
  return `${NUMBERS[count - 1] ?? count} did not fit ${when}. They stay on your list.`;
}
