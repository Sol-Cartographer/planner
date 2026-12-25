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

export class News {
  private readonly app: PhoneApp;
  private readonly isTyping: () => boolean;
  private lastBeat: number;
  private turn: Promise<void> = Promise.resolve();
  /** Whether the person was away for long and the planner is not opened afresh yet. */
  private owesOpening = false;
  /** Thoughts from an address that could not be saved yet. They last as long as the page does, because there is nowhere else to put them. */
  private readonly unsaved: string[] = [];

  constructor(app: PhoneApp, isTyping: () => boolean) {
    this.app = app;
    this.isTyping = isTyping;
    this.lastBeat = app.now().getTime();
  }

  /** The first opening. What the phone tells meanwhile waits for it. */
  begin(): Promise<void> {
    return this.inTurn(async () => {
      await this.app.open();
      await this.workOffPresses();
    });
  }

  /** For every half minute. */
  beat(): Promise<void> {
    return this.inTurn(() => this.keepUp());
  }

  hear(news: PhoneNews): Promise<void> {
    return this.inTurn(() => this.answer(news));
  }

  /** Whatever goes wrong with one of them does not keep back the next. */
  private inTurn(action: () => Promise<void>): Promise<void> {
    const done = this.turn.then(action);
    this.turn = done.catch(() => undefined);
    return done;
  }

  private async answer(news: PhoneNews): Promise<void> {
    const { app } = this;
    await this.keepUp({ mayReadMore: true });
    if (news.name === 'filesChanged') await tellOfChanges(app.session, news.paths.map((path) => ({ before: path, after: path })));
    if (news.name === 'opened') await this.follow(news.url);
    if (news.name === 'front') {
      await app.askPhone();
      await app.session.readTray();
      await app.session.sortTray();
    }
    // At any news, because it may have brought the note that a press waits for.
    await this.workOffPresses();
  }

  /**
   * An app that is closed stands still, so the time since the last beat is how long the person was away. After some news,
   * a note that could not be read at the last opening may be there.
   */
  private async keepUp({ mayReadMore = false } = {}): Promise<void> {
    const { app } = this;
    const now = app.now().getTime();
    this.owesOpening ||= now - this.lastBeat >= LONG_AWAY_MS;
    this.lastBeat = now;
    // Nothing on the page may change under the hands of someone who is typing, so even a new day waits.
    if (this.isTyping()) return;
    if (this.owesOpening || (mayReadMore && !app.session.getState().isWhole)) {
      this.owesOpening = false;
      await app.open();
    }
    await app.session.beat();
    for (const thought of this.unsaved.splice(0)) await this.capture(thought);
  }

  /** The widget shows the card, so an address that asks for nothing in particular leads there. */
  private async follow(url: string): Promise<void> {
    const { session } = this.app;
    const parameters = Object.fromEntries(new URL(url).searchParams);
    session.setMode(asksForDay(parameters) ? 'day' : 'calm');
    if (asksToCapture(parameters)) session.openSheet('capture');
    const thought = thoughtFromAddress(parameters);
    if (thought !== null) await this.capture(thought);
  }

  /** One that cannot be saved is tried again at every beat, because its words are nowhere else. */
  private async capture(thought: string): Promise<void> {
    if (!(await this.app.session.capture(thought))) this.unsaved.push(thought);
  }

  /** Not while a note cannot be read, because a task or a block that is missing would pass for one that is gone. */
  private async workOffPresses(): Promise<void> {
    const { phone, session, now } = this.app;
    if (!session.getState().isWhole) return;
    await workOff(await phone.ask('pings.pressed'), session, now(), () => phone.ask('pings.done', { count: 1 }));
  }
}
