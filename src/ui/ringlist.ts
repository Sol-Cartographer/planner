/**
 * Keeps up the list of what has to ring while Obsidian is closed. A shortcut makes reminders of it once Obsidian is left, and a
 * phone looks up after every absence whether that was done. There is one list for all tabs, and nothing waits for it.
 */

import { minuteAt, toDay } from '../core/dates.ts';
import type { PingInput } from '../core/pings.ts';
import { clockAt, isSomeUnset, listOf, newList, ringsAhead, sameRings, standing, stillToCome } from '../core/rings.ts';
import type { Ring } from '../core/rings.ts';
import type { SavedTimer } from '../core/timer.ts';
import type { Block, Day } from '../core/types.ts';
import type { Settings } from '../settings.ts';
import type { Store } from '../store/store.ts';
import { namedHardStop } from './calm/model.ts';
import type { SessionState } from './sessionstate.ts';

/** How long the shortcut has for its work once Obsidian was left. */
const TIME_TO_SET_MS = 60 * 1000;

/** The same empty list each time, because `isSamePlan` tells a change by whether a part is another object. */
const NO_BLOCKS: readonly Block[] = [];

/** What the list needs of the app around it. */
export interface RingsAround {
  store: Pick<Store, 'loadRings' | 'changeRings'>;
  now: () => Date;
  settings: () => Settings;
  /** What the tab in use holds; null while none is open. */
  state: () => SessionState | null;
  /** Whether the person can see a tab of Focus just now. */
  isSeen: () => boolean;
  /** The timer that runs, in whichever tab. */
  timer: () => SavedTimer | null;
  /** Null on a computer, where there is none and so nothing to look up. */
  runShortcut: (() => void) | null;
}

/** Everything the list is worked out from. */
interface Plan extends PingInput {
  asAlarm: boolean;
}

export class RingList {
  private readonly around: RingsAround;
  private turn: Promise<void> = Promise.resolve();
  /** Whether the list was kept up here, so that it is emptied once that is switched off. One that only another device keeps is left alone. */
  private isKept: boolean;
  /** What the list was last worked out from, and what came of it. */
  private plan: Plan | null = null;
  private rings: readonly Ring[] = [];
  /** The last day on which the person saw Focus. The hard stop and the word a day count from it, or they would never end on a Mac that stays on. */
  private lookedIn: Day;
  /** From when on it is due to look up what was set, in milliseconds; null for not before Obsidian is left again. */
  private lookFrom: number | null = 0;
  /** Whether something was not set by then. */
  private isUnset = false;
  private readonly followers = new Set<(isUnset: boolean) => void>();

  constructor(around: RingsAround) {
    this.around = around;
    this.isKept = around.settings().rings.on;
    this.lookedIn = toDay(around.now());
  }

  /** For whenever something may have changed. All that changes in one go is written once. What could not be written is tried again at the next change. */
  keepUp(): void {
    this.turn = this.turn.then(() => this.catchUp()).catch(() => undefined);
  }

  /** For once the tabs show the notes of another folder, which has a list of its own. */
  startOver(): void {
    this.plan = null;
    this.lookFrom = null;
    this.say(false);
    this.keepUp();
  }

  /** For when the person goes on with something else. */
  leave(): void {
    this.lookFrom ??= this.around.now().getTime() + TIME_TO_SET_MS;
  }

  /** Within a minute the shortcut may still be at work, so nothing is looked up then but whether a fault from before is mended. */
  comeBack(): void {
    if (!this.isLookDue) this.lookFrom = this.isUnset ? 0 : null;
    this.keepUp();
  }

  runShortcut(): void {
    this.around.runShortcut?.();
  }

  /** Tells whether something was not set, now and whenever that changes, until what this returns is called. */
  follow(tell: (isUnset: boolean) => void): () => void {
    this.followers.add(tell);
    tell(this.isUnset);
    return () => {
      this.followers.delete(tell);
    };
  }

  /** How things stand, in words, once all that is on its way is written. */
  async standing(): Promise<string> {
    await this.turn;
    return standing(await this.around.store.loadRings(), clockAt(this.around.now()));
  }

  private get isLookDue(): boolean {
    const { runShortcut, now } = this.around;
    return runShortcut !== null && this.lookFrom !== null && now().getTime() > this.lookFrom;
  }

  private async catchUp(): Promise<void> {
    if (!this.around.settings().rings.on) return this.empty();
    this.isKept = true;
    // Before anything is written, because this is still the list as it was when Obsidian was left.
    if (this.isLookDue) await this.look();

    const state = this.around.state();
    const now = this.around.now();
    if (this.around.isSeen()) this.lookedIn = toDay(now);
    if (!state || !isAllKnown(state, toDay(now))) return;
    const plan = this.planOf(state, now);
    // A timer changes the state every second, and none of that matters here.
    if (this.plan && isSamePlan(this.plan, plan)) return;
    await this.write(plan, clockAt(now));
    // What was not set may be off the list now, or over.
    if (this.isUnset) await this.look();
  }

  /** The shortcut takes away what is left once the list is empty. */
  private async empty(): Promise<void> {
    if (!this.isKept) return;
    await this.around.store.changeRings((list) => (list === null ? null : listOf([])));
    this.isKept = false;
    this.plan = null;
    this.say(false);
  }

  /** Writes only what is new here. Two devices keep the file, and iCloud makes a second one of a write too many. */
  private async write(plan: Plan, now: string): Promise<void> {
    const rings = ringsAhead(plan, plan.asAlarm, now);
    const isNew = !this.plan || !sameRings(stillToCome(this.rings, now), rings);
    if (isNew) await this.around.store.changeRings((list) => newList(list, rings, now));
    this.plan = plan;
    this.rings = rings;
  }

  private async look(): Promise<void> {
    this.lookFrom = null;
    const files = await this.around.store.loadRings().catch(() => null);
    if (files) this.say(isSomeUnset(files, clockAt(this.around.now())));
  }

  private say(isUnset: boolean): void {
    if (isUnset === this.isUnset) return;
    this.isUnset = isUnset;
    for (const tell of this.followers) tell(isUnset);
  }

  private planOf(state: SessionState, now: Date): Plan {
    const { tasks, appointments, blocks, look } = state;
    const { rings, hardStop } = this.around.settings();
    return {
      today: this.lookedIn,
      minute: minuteAt(now),
      tasks,
      appointments,
      blocks: look.parts.day ? blocks : NO_BLOCKS,
      hardStop: namedHardStop(state, hardStop),
      dailyWordAt: rings.dailyWordAt,
      timer: this.around.timer(),
      asAlarm: rings.alarm,
    };
  }
}

/** Whether every note could be read, and today: on a new day a tab opens afresh within moments, unless a timer or its win is on screen. */
function isAllKnown({ isWhole, phase, today }: SessionState, day: Day): boolean {
  return isWhole && (today === day || phase === 'running' || phase === 'won');
}

/** The session makes a new list whenever one changes, so the same ones mean that nothing did. */
function isSamePlan(one: Plan, other: Plan): boolean {
  return (Object.keys(one) as (keyof Plan)[]).every((part) => one[part] === other[part]);
}
