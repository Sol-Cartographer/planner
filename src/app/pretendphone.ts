/** A phone that is only pretended, for tests and for looking at the app in a browser. It keeps the agreement in `phone.ts` as the real one has to. */

import { timeOf } from '../core/dayplan.ts';
import { minuteAt, toDay } from '../core/dates.ts';
import { againAt } from '../core/pings.ts';
import type { Ping } from '../core/pings.ts';
import type { Outside } from '../core/types.ts';
import type { WidgetEntry } from '../core/widget.ts';
import { MemoryFiles } from '../store/memoryfiles.ts';
import type { Allowed, Home, Phone, PhoneCall, PhoneCalls, PhoneNews, PingKey, Press } from './phone.ts';

type Input<Name extends PhoneCall> = Parameters<PhoneCalls[Name]>;
type Answer<Name extends PhoneCall> = ReturnType<PhoneCalls[Name]>;
type Answers = { [Name in PhoneCall]: (...input: Input<Name>) => Answer<Name> | Promise<Answer<Name>> };

/** A ping that is still to ring, when, and who set it: the page with the rest of the plan, its timer, or the phone at this press of Later. */
interface Waiting {
  ping: Ping;
  at: string;
  from: 'plan' | 'timer' | Press;
}

const OWN_HOME: Home = { kind: 'own', name: 'Focus' };

/** A timer that is taken away this shortly before its end has run out. */
const RAN_OUT_MS = 2000;

export class PretendPhone implements Phone {
  /** The notes in the folder that is in use. */
  files: MemoryFiles;
  home = OWN_HOME;
  /** What the person picks when they are asked for a folder, for a copy and for their calendars; null when they change their mind. */
  folderToPick: { name: string; files: MemoryFiles } | null = null;
  copyToPick: string | null = null;
  calendarToPick: Outside | null = null;

  /** What the person says when the phone asks whether Focus may ring, or read the calendar. */
  says: Exclude<Allowed, 'notAsked'> = 'yes';
  pingsAllowed: Allowed = 'notAsked';
  calendarAllowed: Allowed = 'notAsked';

  /** All that has rung and is still to be seen. */
  rung: Ping[] = [];
  /** What stands in the calendars that count. */
  calendar: Outside = { appointments: [], allDay: [] };
  widget: WidgetEntry[] = [];
  timer: Input<'timer.show'>[0] | null = null;
  settings: string | null = null;
  /** The last copy that went somewhere, and whether the person sends the next one or closes the share sheet. */
  shared: Input<'copy.share'>[0] | null = null;
  sendsCopy = true;
  dressed: Input<'phone.dress'>[0] | null = null;
  felt: Array<'tick' | 'win'> = [];

  /** Every call so far, by its name. */
  readonly asked: PhoneCall[] = [];
  /** Called before every answer: throw to make the call fail, or give a promise that never settles to leave it unanswered. */
  before: (name: PhoneCall) => void | Promise<void> = () => {};

  private readonly own: MemoryFiles;
  private now = new Date(0);
  private waiting: Waiting[] = [];
  private presses: Press[] = [];
  private hear: (news: PhoneNews) => void = () => {};
  private isAway = false;
  private untold: PhoneNews[] = [];

  constructor(files = new MemoryFiles()) {
    this.files = files;
    this.own = files;
  }

  /** What crosses to a real phone is JSON, so here too nothing else gets through. */
  async ask<Name extends PhoneCall>(name: Name, ...input: Input<Name>): Promise<Answer<Name>> {
    this.asked.push(name);
    await this.before(name);
    return structuredClone(await this.answers[name](...(structuredClone(input) as Input<Name>)));
  }

  listen(hear: (news: PhoneNews) => void): void {
    this.hear = hear;
  }

  /** The pings that are still to ring, the soonest first, without the ring of a timer. */
  get pings(): Ping[] {
    const pings = this.waiting.filter(({ from }) => from !== 'timer');
    return pings.sort((a, b) => a.at.localeCompare(b.at)).map(({ ping }) => ping);
  }

  /** A page that is not on the screen stands still, so it hears of it once it is back. */
  tell(news: PhoneNews): void {
    if (this.isAway) this.untold.push(news);
    else this.hear(structuredClone(news));
  }

  /** The person goes to another app, or locks the phone. */
  leave(): void {
    this.isAway = true;
  }

  comeBack(): void {
    this.rung = [];
    if (!this.isAway) return;
    this.isAway = false;
    const untold = this.untold.splice(0);
    const changed = untold.flatMap((news) => (news.name === 'filesChanged' ? news.paths : []));
    if (changed.length > 0) this.tell({ name: 'filesChanged', paths: [...new Set(changed)] });
    this.tell({ name: 'front' });
    for (const news of untold) if (news.name !== 'filesChanged') this.tell(news);
  }

  /** The person taps a ping that has rung, or a key of it, and it goes from the screen. */
  press(ping: Ping, key: PingKey, at: Date): void {
    const press: Press = { ping, key, at: at.toISOString() };
    this.presses.push(press);
    this.rung = this.rung.filter(({ id }) => id !== ping.id);
    const again = key === 'later' ? againAt(at) : null;
    if (again) this.wait({ ...ping, ...again }, press);
    if (key === 'open' || key === 'start') this.comeBack();
    this.tell({ name: 'pressed' });
  }

  /** It is this late by now, so whatever was due has rung. */
  passTo(now: Date): void {
    this.now = now;
    const isDue = ({ at }: Waiting) => at <= momentOf(now);
    this.rung.push(...this.waiting.filter(isDue).map(({ ping }) => ping));
    this.waiting = this.waiting.filter((one) => !isDue(one));
  }

  /** Another device or the Files app writes a note, or takes it away. */
  changeUnderneath(path: string, text: string | null): void {
    if (text === null) this.files.texts.delete(path);
    else this.files.texts.set(path, text);
    this.tell({ name: 'filesChanged', paths: [path] });
  }

  /** The person says a thought to the phone. */
  catchThought(thought: string): void {
    this.changeUnderneath('tray.md', `${this.files.texts.get('tray.md') ?? ''}- ${thought}\n`);
  }

  private readonly answers: Answers = {
    'files.list': ({ folder }) => this.files.list(folder),
    'files.read': ({ path }) => this.files.read(path),
    'files.swap': async ({ path, was, now }) => {
      const is = await this.files.change(path, (text) => (text === was ? now : null));
      return is === now ? { done: true } : { done: false, is };
    },
    'files.move': ({ from, to }) => this.files.move(from, to),
    'files.trash': ({ path }) => this.files.trash(path),
    'files.remove': ({ path }) => this.files.remove(path),

    'folder.current': () => this.home,
    'folder.pick': () => {
      if (this.folderToPick === null) return null;
      const { name, files } = this.folderToPick;
      return this.moveTo({ kind: 'picked', name }, files);
    },
    'folder.useOwn': () => this.moveTo(OWN_HOME, this.own),

    'pings.allowed': () => this.pingsAllowed,
    'pings.ask': () => (this.pingsAllowed = this.answerTo(this.pingsAllowed)),
    'pings.set': ({ pings }) => {
      this.waiting = this.waiting.filter(({ from }) => from !== 'plan');
      for (const ping of pings) this.wait(ping, 'plan');
    },
    'pings.pressed': () => this.presses,
    'pings.done': ({ count }) => {
      const done = this.presses.splice(0, count);
      this.waiting = this.waiting.filter(({ from }) => done.every((press) => press !== from));
    },

    'calendar.allowed': () => this.calendarAllowed,
    'calendar.ask': () => (this.calendarAllowed = this.answerTo(this.calendarAllowed)),
    'calendar.choose': () => {
      this.checkCalendar();
      this.calendar = this.calendarToPick ?? this.calendar;
    },
    'calendar.read': ({ from, to }) => {
      this.checkCalendar();
      const isAsked = ({ day }: { day: string }) => day >= from && day <= to;
      return { appointments: this.calendar.appointments.filter(isAsked), allDay: this.calendar.allDay.filter(isAsked) };
    },

    'widget.set': ({ entries }) => void (this.widget = entries),
    'timer.show': (timer) => {
      this.timer = timer.startsAt <= timer.endsAt ? timer : null;
      this.waiting = this.waiting.filter(({ from }) => from !== 'timer');
      if (timer.ring) this.wait(timer.ring, 'timer', momentOf(new Date(timer.endsAt)));
    },
    'timer.hide': () => {
      this.timer = null;
      const ranOut = momentOf(new Date(this.now.getTime() + RAN_OUT_MS));
      this.waiting = this.waiting.filter(({ from, at }) => from !== 'timer' || at <= ranOut);
    },

    'settings.load': () => this.settings,
    'settings.save': ({ text }) => void (this.settings = text),

    'copy.share': (copy) => {
      if (this.sendsCopy) this.shared = copy;
      return this.sendsCopy;
    },
    'copy.pick': () => this.copyToPick,

    'phone.feel': ({ what }) => void this.felt.push(what),
    'phone.keyboard': () => this.tell({ name: 'keyboard' }),
    'phone.openSettings': () => undefined,
    'phone.dress': (dress) => void (this.dressed = dress),
  };

  private wait(ping: Ping, from: Waiting['from'], at = `${ping.day} ${ping.time}`): void {
    this.waiting.push({ ping, at, from });
  }

  /** A phone asks once. After that only its own settings can change the answer. */
  private answerTo(allowed: Allowed): Allowed {
    return allowed === 'notAsked' ? this.says : allowed;
  }

  private checkCalendar(): void {
    if (this.calendarAllowed !== 'yes') throw new Error('Focus may not read the calendar.');
  }

  private moveTo(home: Home, files: MemoryFiles): Home {
    this.home = home;
    this.files = files;
    return home;
  }
}

/** By the phone's own clock, and written so that a later one sorts later. */
function momentOf(date: Date): string {
  return `${toDay(date)} ${timeOf(minuteAt(date))}:${String(date.getSeconds()).padStart(2, '0')}`;
}
