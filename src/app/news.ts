/**
 * What the page does at the phone's news and at every half minute that goes by, one thing after the other. What could not
 * be done at one of them, because of a note or because someone was typing, is done at the next.
 */

import { asksForDay, asksToCapture, thoughtFromAddress } from '../core/handoff.ts';
import { tellOfChanges } from '../ui/notenews.ts';
import type { PhoneNews } from './phone.ts';
import type { PhoneApp } from './phoneapp.ts';
import { workOff } from './presses.ts';

/** Whoever was away this long comes back to a planner opened afresh. */
const LONG_AWAY_MS = 10 * 60 * 1000;

/** All but `keyboard`, which cannot wait for its turn: `start.tsx` acts on it at once. */
type NewsInTurn = Exclude<PhoneNews, { name: 'keyboard' }>;

export class News {
  private readonly app: PhoneApp;
  private readonly isTyping: () => boolean;
  private lastBeat: number;
  private turn: Promise<unknown> = Promise.resolve();
  /** Whether the person was away for long and the planner is not opened afresh yet. */
  private owesOpening = false;
  /** Follows the address that came while the folder with the notes was out of reach. */
  private followLater: (() => void) | null = null;

  constructor(app: PhoneApp, isTyping: () => boolean) {
    this.app = app;
    this.isTyping = isTyping;
    this.lastBeat = app.now().getTime();
  }

  /** The first opening. What the phone tells meanwhile waits for it. */
  begin(): Promise<void> {
    return this.inTurn(() => this.open());
  }

  /** For every half minute. */
  beat(): Promise<void> {
    return this.inTurn(() => this.keepUp());
  }

  /** A thought that comes with the news has a turn of its own, right before. */
  async hear(news: NewsInTurn): Promise<void> {
    const saving = news.name === 'opened' ? this.saveThoughtIn(news.url) : true;
    await this.inTurn(async () => this.answer(news, await saving));
  }

  /** Whatever goes wrong with one of them does not keep back the next. */
  private inTurn<Result>(action: () => Promise<Result>): Promise<Result> {
    const done = this.turn.then(action);
    this.turn = done.catch(() => undefined);
    return done;
  }

  private async open(): Promise<void> {
    await this.app.open();
    const { ready, sheet } = this.app.session.getState();
    if (ready) {
      // Not over the settings, where the person may be choosing another folder.
      if (sheet === null) this.followLater?.();
      this.followLater = null;
    }
    await this.workOffPresses();
  }

  /** `isSaved` is false when a thought came with the news and could not be saved. */
  private async answer(news: NewsInTurn, isSaved: boolean): Promise<void> {
    const { app } = this;
    await this.keepUp({ mayReadMore: true });
    if (news.name === 'filesChanged') {
      await tellOfChanges(app.session, news.paths.map((path) => ({ before: path, after: path })));
      if (news.paths.includes('tray.md')) await app.session.readTray();
    }
    if (news.name === 'opened') this.follow(news.url, isSaved);
    if (news.name === 'front') await app.askPhone();
    // Both at any news, because it may have brought the note that a thought or a press waits for.
    await app.session.sortTray();
    await this.workOffPresses();
  }

  /**
   * An app that is closed stands still, so the time since the last beat is how long the person was away. After some news,
   * a note that could not be read at the last opening may be there. A folder that was out of reach may be back at any time.
   */
  private async keepUp({ mayReadMore = false } = {}): Promise<void> {
    const { app } = this;
    const now = app.now().getTime();
    this.owesOpening ||= now - this.lastBeat >= LONG_AWAY_MS;
    this.lastBeat = now;
    // Nothing on the page may change under the hands of someone who is typing, so even a new day waits.
    if (this.isTyping()) return;
    const { ready, isWhole } = app.session.getState();
    if (this.owesOpening || !ready || (mayReadMore && !isWhole)) {
      this.owesOpening = false;
      await this.open();
    }
    await app.session.beat();
  }

  /** Its turn can take a while, and its words are nowhere else, so the phone keeps them from now on. */
  private async saveThoughtIn(url: string): Promise<boolean> {
    const thought = thoughtFromAddress(parametersOf(url));
    return thought === null || this.app.draft.saveThought(thought, () => this.inTurn(() => this.app.session.capture(thought)));
  }

  /** The widget shows the card, so an address that asks for nothing in particular leads there. */
  private follow(url: string, isSaved: boolean): void {
    const { phone, session } = this.app;
    // While the notes are out of reach there is nothing to lead to, and what says so stays on the screen.
    if (!session.getState().ready) {
      this.followLater = () => this.follow(url, isSaved);
      return;
    }
    const parameters = parametersOf(url);
    // A thought that could not be saved stands in the field by now.
    const toField = asksToCapture(parameters) || !isSaved;
    session.setMode(asksForDay(parameters) && !toField ? 'day' : 'calm');
    if (!toField) return;
    session.openSheet('capture');
    // Its field is drawn by the time the phone answers.
    void phone.ask('phone.keyboard');
  }

  /** Not while a note cannot be read, because a task or a block that is missing would pass for one that is gone. */
  private async workOffPresses(): Promise<void> {
    const { app } = this;
    if (!app.session.getState().isWhole) return;
    await workOff(await app.phone.ask('pings.pressed'), app.session, {
      now: app.now(),
      done: () => app.phone.ask('pings.done', { count: 1 }),
      ringAgain: (wordAgain) => app.changeSettings({ wordAgain }),
    });
  }
}

function parametersOf(url: string): Record<string, string> {
  return Object.fromEntries(new URL(url).searchParams);
}
