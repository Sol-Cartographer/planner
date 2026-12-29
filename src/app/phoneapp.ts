/** The app on a phone, apart from how it is drawn: a session over the notes there, what the person has set, and what the phone allows. */

import { minuteOfDay } from '../core/alerts.ts';
import { addDays, toDay } from '../core/dates.ts';
import { NO_TIDY_CONSENT } from '../core/tidy.ts';
import { NoteStore } from '../store/notes.ts';
import { Draft } from '../ui/draft.ts';
import { forgetUnsaved } from '../ui/saving.ts';
import { FocusSession } from '../ui/session.ts';
import type { Host } from '../ui/session.ts';
import { Ahead } from './ahead.ts';
import { createHost } from './apphost.ts';
import { settingsFrom } from './appsettings.ts';
import type { AppSettings } from './appsettings.ts';
import type { Allowed, Home, Phone } from './phone.ts';
import { PhoneFiles } from './phonefiles.ts';

export interface PhoneAppOptions {
  phone: Phone;
  now: () => Date;
  isDark: () => boolean;
  version: string;
}

/** What only the phone knows. Most of it can be changed in the phone's own settings, so it is asked again when the person comes back. */
interface PhoneSays {
  pings: Allowed;
  calendar: Allowed;
  home: Home;
}

/** How long "Not now" holds for the question about pings. */
const DAYS_PUT_OFF = 7;

/** What counts before the phone has said anything. Without the yes, a phone that fails to answer would be told to drop every ping it holds. */
const NOTHING_SAID: PhoneSays = { pings: 'yes', calendar: 'notAsked', home: { kind: 'own', name: 'Focus' } };

export class PhoneApp {
  readonly phone: Phone;
  readonly now: () => Date;
  readonly files: PhoneFiles;
  /** The half typed thought, whichever folder is in use. */
  readonly draft: Draft;
  /** The same for everything on somebody's mind at once. */
  readonly heap: Draft;
  /** A new one for every folder. */
  session: FocusSession;
  settings: AppSettings;
  phoneSays: PhoneSays;
  /** Called when something changed here, which the session does not tell of. */
  draw: () => void = () => {};
  private readonly store: NoteStore;
  private readonly host: Host;
  private readonly ahead: Ahead;
  private hasFailedToOpen = false;

  static async begin(options: PhoneAppOptions): Promise<PhoneApp> {
    const { phone } = options;
    // Whatever the phone cannot say, the planner opens.
    const [saved, home] = await Promise.all([
      phone.ask('settings.load').catch(() => null),
      phone.ask('folder.current').catch(() => NOTHING_SAID.home),
    ]);
    const app = new PhoneApp(options, settingsFrom(saved), { ...NOTHING_SAID, home });
    // Nothing waits for the rest: a phone that was only just switched on takes ten seconds to say whether Focus may ring.
    void app.askWhatIsAllowed();
    return app;
  }

  private constructor({ phone, now, ...options }: PhoneAppOptions, settings: AppSettings, phoneSays: PhoneSays) {
    this.phone = phone;
    this.now = now;
    this.settings = settings;
    this.phoneSays = phoneSays;
    this.files = new PhoneFiles(phone);
    this.draft = new Draft(settings.draft, (draft) => this.keep({ draft }));
    this.heap = new Draft(settings.heap, (heap) => this.keep({ heap }));
    this.store = new PhoneNotes(this);
    this.host = createHost(this, options);
    this.ahead = new Ahead(this);
    this.session = this.newSession();
  }

  /** Reads the notes. When not even their folder can be looked into, the screen says so and every beat tries again. */
  async open(): Promise<void> {
    await this.session.open().catch(() => (this.hasFailedToOpen = true));
    this.draw();
  }

  /** Whether there is nothing to show, because the folder with the notes could not be looked into so far. */
  get isOutOfReach(): boolean {
    return this.hasFailedToOpen && !this.session.getState().ready;
  }

  changeSettings(changes: Partial<AppSettings>): void {
    this.keep(changes);
    this.changed();
  }

  /** False for no time, or when no day would be left between the first two. Then all stay, and drawing again puts the old one back in its field. */
  setTime(which: 'dayStart' | 'hardStop' | 'dailyWordAt', time: string): boolean {
    const wanted = { ...this.settings, [which]: time };
    const from = minuteOfDay(wanted.dayStart);
    const until = minuteOfDay(wanted.hardStop);
    const isFine = from !== null && until !== null && from < until && minuteOfDay(wanted.dailyWordAt) !== null;
    if (isFine) this.changeSettings({ [which]: time });
    else this.draw();
    return isFine;
  }

  /** For when the person is back, who may have changed all of it. */
  async askPhone(): Promise<void> {
    const home = await this.phone.ask('folder.current').catch(() => this.phoneSays.home);
    this.phoneSays = { ...this.phoneSays, home };
    await this.askWhatIsAllowed();
  }

  /** Where the phone does not answer, what it said before still counts. */
  private async askWhatIsAllowed(): Promise<void> {
    const [pings, calendar] = await Promise.all([
      this.phone.ask('pings.allowed').catch(() => this.phoneSays.pings),
      this.phone.ask('calendar.allowed').catch(() => this.phoneSays.calendar),
    ]);
    this.phoneSays = { ...this.phoneSays, pings, calendar };
    this.changed();
  }

  /**
   * Whether to ask now if Focus may ring, unless the phone or "Not now" has settled it. It is asked as soon as there is a card or
   * something planned, or the first timer would end without a sound. Never while one runs, because someone who has just begun is
   * not to be asked anything.
   */
  get asksAboutPings(): boolean {
    const { phase, sheet, problem } = this.session.getState();
    const isSettled = this.phoneSays.pings !== 'notAsked' || toDay(this.now()) < this.settings.pingsPutOffUntil;
    const hasWhatRings = this.session.card !== null || this.ahead.hasPings;
    return hasWhatRings && phase !== 'running' && !isSettled && sheet === null && problem === null;
  }

  putOffPings(): void {
    this.changeSettings({ pingsPutOffUntil: addDays(toDay(this.now()), DAYS_PUT_OFF) });
  }

  async allowPings(): Promise<void> {
    const pings = await this.phone.ask('pings.ask');
    this.phoneSays = { ...this.phoneSays, pings };
    this.changed();
  }

  /** Shows the phone's calendar beside the plan, or no longer. The phone asks the person the first time. */
  async showCalendar(isWanted: boolean): Promise<void> {
    if (isWanted && this.phoneSays.calendar === 'notAsked') {
      const calendar = await this.phone.ask('calendar.ask');
      this.phoneSays = { ...this.phoneSays, calendar };
    }
    this.changeSettings({ showsCalendar: isWanted && this.phoneSays.calendar === 'yes' });
    await this.session.readCalendars();
  }

  /** Has the person pick which of their calendars count. */
  async chooseCalendars(): Promise<void> {
    await this.phone.ask('calendar.choose');
    await this.session.readCalendars();
  }

  /** For the key on the Day screen. After a no, the settings say where that can be changed. */
  async connectCalendar(): Promise<void> {
    await this.showCalendar(true);
    if (!this.settings.showsCalendar) this.session.openSheet('settings');
  }

  /** Goes on with the notes of another folder, afresh. Nothing of the old ones stays: not here, not with the phone, and not the yes to tidying them. */
  async changeFolder(how: 'folder.pick' | 'folder.useOwn'): Promise<void> {
    const wasOwn = this.phoneSays.home.kind === 'own';
    const home = await this.phone.ask(how);
    if (home === null) return;
    this.phoneSays = { ...this.phoneSays, home };
    this.session.close();
    forgetUnsaved();
    this.ahead.takeBack();
    this.session = this.newSession();
    this.hasFailedToOpen = false;
    this.changeSettings({ tidy: NO_TIDY_CONSENT });
    await this.open();
    if (wasOwn && home.kind === 'picked') this.offerWayBack(home);
  }

  /** For someone who only wanted to see what the key does, and now sees none of their tasks. */
  private offerWayBack({ name }: Home): void {
    this.session.offerUndo({
      line: `Focus now uses the folder “${name}”`,
      putBack: () => this.changeFolder('folder.useOwn').then(() => true, () => false),
      // What is typed in a sheet is saved as the sheet goes, and that would be in the other folder.
      stands: ({ sheet }) => sheet === null,
    });
  }

  /** Draws nothing, because a field that is being typed in would get back what it said a letter ago. */
  private keep(changes: Partial<AppSettings>): void {
    this.settings = { ...this.settings, ...changes };
    // All of them are saved each time, so what does not arrive now arrives with the next change.
    void this.phone.ask('settings.save', { text: JSON.stringify(this.settings) }).catch(() => undefined);
  }

  private newSession(): FocusSession {
    const session = new FocusSession(this.store, this.host, this.settings.look);
    session.subscribe(this.ahead.keepUp);
    return session;
  }

  private changed(): void {
    this.ahead.keepUp();
    this.draw();
  }
}

/**
 * The notes on the phone. `next.md` is for Obsidian's own widget, so it is written only in a folder the person picked,
 * which can be in their vault.
 */
class PhoneNotes extends NoteStore {
  private readonly app: PhoneApp;

  constructor(app: PhoneApp) {
    super(app.files, () => toDay(app.now()));
    this.app = app;
  }

  override async saveNext(text: string): Promise<void> {
    if (this.app.phoneSays.home.kind === 'picked') await super.saveNext(text);
  }
}
