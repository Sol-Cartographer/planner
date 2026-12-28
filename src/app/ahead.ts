/**
 * Tells the phone what lies ahead, so that with the app closed it rings and shows the right thing: the timer with its ring,
 * the pings of the plan, and the widget. Each is handed over at once when it has changed, and only then, to spare the battery.
 */

import { addDays, minuteAt, toDay } from '../core/dates.ts';
import { timeOf } from '../core/dayplan.ts';
import { plainWords } from '../core/logline.ts';
import { nextUp } from '../core/next.ts';
import { pingsAhead, timerPing } from '../core/pings.ts';
import type { Ping, PingInput } from '../core/pings.ts';
import { isAvailable } from '../core/rank.ts';
import type { Block, Day, RunCard } from '../core/types.ts';
import { widgetEntries } from '../core/widget.ts';
import type { WidgetEntry } from '../core/widget.ts';
import { namedHardStop } from '../ui/calm/model.ts';
import type { Phase } from '../ui/session.ts';
import type { PhoneCalls } from './phone.ts';
import type { PhoneApp } from './phoneapp.ts';

type TimerShown = Parameters<PhoneCalls['timer.show']>[0];

/** Everything that what is handed over is worked out from. */
interface Plan extends PingInput {
  run: readonly RunCard[];
  position: number;
  phase: Phase;
  /** The word a day that comes once more, because Later was pressed on it. */
  wordAgain: Ping | null;
  /** Whether the person lets Focus ring. */
  mayRing: boolean;
  /** Whether every note could be read. */
  isWhole: boolean;
}

/** The same empty list each time, because `isSamePlan` tells a change by whether a part is another object. */
const NO_BLOCKS: readonly Block[] = [];

export class Ahead {
  /** Whether something that was planned would ring. The hard stop and the word a day do not count, because they lie ahead on any day. */
  hasPings = false;
  private readonly app: PhoneApp;
  private readonly timer: Handover<TimerShown | null>;
  private readonly pings: Handover<Ping[]>;
  private readonly widget: Handover<WidgetEntry[]>;
  private seen: Plan | null = null;

  constructor(app: PhoneApp) {
    const { phone } = app;
    this.app = app;
    this.timer = new Handover(timerOf, (timer) => (timer ? phone.ask('timer.show', timer) : phone.ask('timer.hide')));
    this.pings = new Handover(pingsOf, (pings) => phone.ask('pings.set', { pings }));
    this.widget = new Handover(entriesOf, (entries) => phone.ask('widget.set', { entries }));
  }

  /** For whenever something may have changed. It waits for all that changes in one go, which is over before anyone can lock the phone. */
  keepUp = (): void => queueMicrotask(() => this.lookAgain());

  /** For when the notes it was about are no longer the ones in use. */
  takeBack(): void {
    this.hasPings = false;
    this.timer.replace(null);
    this.pings.replace([]);
    this.widget.replace([]);
  }

  private lookAgain(): void {
    const plan = this.plan();
    // A timer changes the state every second, and none of that matters here.
    if (this.seen && isSamePlan(this.seen, plan)) return;
    this.seen = plan;
    this.hasPings = pingsAhead({ ...plan, hardStop: '', dailyWordAt: '' }).length > 0;

    // While a note cannot be read, the phone may hold what is missing here, even a timer that runs, so nothing there is touched.
    // Only the timer of the card on screen is shown all the same, and taken off when it is over.
    if (plan.isWhole || plan.phase !== 'card' || this.timer.isKnown) this.timer.keepUp(plan);
    if (!plan.isWhole) return;
    this.pings.keepUp(plan);
    this.widget.keepUp(plan);
  }

  private plan(): Plan {
    const { session, settings, phoneSays } = this.app;
    const state = session.getState();
    const { isWhole, tasks, run, position, phase, appointments, blocks, look } = state;
    const now = this.app.now();
    return {
      today: toDay(now),
      minute: minuteAt(now),
      tasks,
      run,
      position,
      phase,
      appointments,
      blocks: look.parts.day ? blocks : NO_BLOCKS,
      timer: session.running,
      hardStop: namedHardStop(state, settings.hardStop),
      dailyWordAt: settings.dailyWord ? settings.dailyWordAt : '',
      wordAgain: settings.dailyWord ? settings.wordAgain : null,
      mayRing: phoneSays.pings === 'yes',
      isWhole,
    };
  }
}

/** One thing the phone is handed: after the one before it has arrived, and not again while it would be the same. */
class Handover<Thing> {
  private readonly workOut: (plan: Plan) => Thing;
  private readonly hand: (thing: Thing) => Promise<void>;
  /** What the phone has was worked out from this; null when that is not known. */
  private handed: Plan | null = null;
  private last: Promise<void> = Promise.resolve();

  constructor(workOut: (plan: Plan) => Thing, hand: (thing: Thing) => Promise<void>) {
    this.workOut = workOut;
    this.hand = hand;
  }

  /** Whether it is known what the phone has. */
  get isKnown(): boolean {
    return this.handed !== null;
  }

  keepUp(plan: Plan): void {
    const thing = this.workOut(plan);
    // Both are worked out for this minute, because what has gone by since the last time is no change.
    const hasIt = this.handed !== null && isSame(this.workOut({ ...this.handed, minute: plan.minute }), thing);
    if (!hasIt) this.replace(thing, plan);
  }

  replace(thing: Thing, from: Plan | null = null): void {
    this.handed = from;
    const arrived = this.last.then(() => this.hand(thing));
    // One that did not arrive is not known to the phone, so the next change hands it over again.
    this.last = arrived.catch(() => {
      if (this.handed === from) this.handed = null;
    });
  }
}

function isSame(one: unknown, other: unknown): boolean {
  return JSON.stringify(one) === JSON.stringify(other);
}

/** The session makes a new list whenever one changes, so the same ones mean that nothing did. */
function isSamePlan(one: Plan, other: Plan): boolean {
  return (Object.keys(one) as (keyof Plan)[]).every((part) => one[part] === other[part]);
}

/** None while the phone may not ring, so that all of them are handed over once it may. */
function pingsOf(plan: Plan): Ping[] {
  const { wordAgain, mayRing } = plan;
  if (!mayRing) return [];
  return wordAgain && isStillToCome(wordAgain, plan) ? [...pingsAhead(plan), wordAgain] : pingsAhead(plan);
}

/** Not once something was done about its task: a ping for pills that were taken meanwhile would have somebody take them twice. */
function isStillToCome({ day, time, taskId }: Ping, { today, minute, tasks }: Plan): boolean {
  const task = tasks.find(({ id }) => id === taskId);
  const isUntouched = task !== undefined && isAvailable(task, today) && task.lastStarted !== today;
  return isUntouched && `${day} ${time}` > `${today} ${timeOf(minute)}`;
}

function entriesOf(plan: Plan): WidgetEntry[] {
  const { run, position, tasks, today, timer } = plan;
  const nextOn = (day: Day) => nextUp(run, position, tasks, day);
  return widgetEntries({ ...plan, next: nextOn(today), nextTomorrow: nextOn(addDays(today, 1)), working: timer !== null });
}

function timerOf({ timer, run, position, tasks, mayRing }: Plan): TimerShown | null {
  const card = run[position];
  if (!timer || !card) return null;
  return {
    title: plainWords(card.task.title),
    step: plainWords(card.step),
    startsAt: timer.startedAt,
    endsAt: timer.endsAt,
    ring: mayRing ? timerPing(timer, tasks) : null,
  };
}
