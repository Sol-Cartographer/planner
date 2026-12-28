/**
 * The agreement between the app's page and the shell round it in `ios/`. All that the shell has to keep is said here.
 *
 * - The page posts `{ name, input }` to the message handler `focus` and gets the answer, all of it plain JSON. The input
 *   is null for a call that takes none, and an answer that is null comes as null.
 * - Every call is answered or fails within ten seconds, except those that wait for the person: `pings.ask`,
 *   `calendar.ask`, `calendar.choose`, `folder.pick`, `copy.share` and `copy.pick`. One that has begun to change something by
 *   then is answered once that is done. One that fails has changed nothing.
 * - The page is there before the phone has found the folder with the notes, so what it asks about them waits for that. A folder
 *   that is out of reach is looked for anew at every such call.
 * - Calls of the same name are carried out in the order they came.
 * - The page saves as it is hidden, so a call that has come in is finished after the app has left the screen, too.
 * - What has rung can no longer be seen once the app is on the screen. The page hears of a press on it as ever.
 * - When iOS ends the page by itself, the shell loads it again.
 * - A day is `YYYY-MM-DD` and a time `HH:MM`, by the phone's own clock. A moment is an ISO time.
 */

import type { Ping } from '../core/pings.ts';
import type { Day, Outside } from '../core/types.ts';
import type { WidgetEntry } from '../core/widget.ts';

/** Whether a file was rewritten; if not, what it says instead of what was expected, null when it is not there. */
export type Swap = { done: true } | { done: false; is: string | null };

/** Where the notes are: in the app's own folder, which the Files app shows under On My iPhone, or in one the person picked. */
export interface Home {
  kind: 'own' | 'picked';
  name: string;
}

/** What the person said when the phone asked for them. It asks once; after that only its own settings can change the answer. */
export type Allowed = 'yes' | 'no' | 'notAsked';

/**
 * `open` is a tap on the ping itself. It and `start` bring the app to the front, the other two do not. At `later` the phone
 * sets the same ping again by itself, with a new day and time in it: an hour after the minute of the press, up to the next
 * five-minute mark (15:35 for 14:31), and not at all when that would be tomorrow.
 */
export type PingKey = 'open' | 'start' | 'later' | 'notToday';

/** A tap or a key on a ping, and the moment of it. */
export interface Press {
  ping: Ping;
  key: PingKey;
  at: string;
}

/**
 * The notes are text files, named by their path in the folder in use: `tasks/Call mum.md`. One that iCloud has not brought
 * down yet is there: it is listed, it cannot be read or written, and the phone sends for it. The shell writes one of them by
 * itself: a thought caught by voice goes to the end of `tray.md`, as `- Call the vet`, in one step as `files.swap` does it,
 * and the page hears of it as `filesChanged`.
 */
export interface PhoneCalls {
  /** Every `.md` file in this folder, at any depth; none when there is no such folder. Fails when the folder in use is out of reach. */
  'files.list': (input: { folder: string }) => string[];
  /** The whole text, or null when there is no such file. Fails when it is there and cannot be read. */
  'files.read': (input: { path: string }) => string | null;
  /**
   * Writes `now` in one step with making sure that the file still says `was`: the text as `files.read` gives it, or null
   * for no file. When the app ends in the middle of it, the file says one of the two and is never empty. Makes the folders
   * it needs. Fails when the file is there and cannot be read.
   */
  'files.swap': (input: { path: string; was: string | null; now: string }) => Swap;
  /** False, and nothing done, when there is no such file or the new place is taken. */
  'files.move': (input: { from: string; to: string }) => boolean;
  /** Puts it, under a free name, in `Trash` beside the notes, or in `.trash` in a picked folder. False when there is no such file. */
  'files.trash': (input: { path: string }) => boolean;
  /** Removes it for good. Nothing happens when there is no such file. */
  'files.remove': (input: { path: string }) => void;

  'folder.current': () => Home;
  /** The person picks a folder, which is in use from then on; null when they changed their mind. */
  'folder.pick': () => Home | null;
  'folder.useOwn': () => Home;

  'pings.allowed': () => Allowed;
  'pings.ask': () => Allowed;
  /**
   * Takes the place of all that were set this way and still wait, and answers once they are set. The ring of a timer and what
   * `later` set again are kept apart from them, and stay. `id` names the notification. A ping shows and sounds with the app
   * on the screen, too, and one with a `taskId` has the keys Start, Later and Not today. A time that the clocks skip that day
   * rings at the next minute there is.
   */
  'pings.set': (input: { pings: Ping[] }) => void;
  /** The presses that are not done with, the oldest first. The phone keeps them, also when the app ends. */
  'pings.pressed': () => Press[];
  /** The page is done with the oldest `count` of them. The phone forgets those, and takes back what `later` set again at them. */
  'pings.done': (input: { count: number }) => void;

  'calendar.allowed': () => Allowed;
  'calendar.ask': () => Allowed;
  /**
   * The person picks in Apple's own list which calendars count. Until then all of them do, and from then on only those.
   * Answers once the list has gone. Fails when the calendar may not be read.
   */
  'calendar.choose': () => void;
  /**
   * What stands on these days, both included, in the calendars that count, without what was cancelled. An event over
   * midnight has a part on each day, and one of whole days is in `allDay` for each. Its `minutes` are null when it has no
   * end, and one without a title is called Busy. Fails when the calendar may not be read.
   */
  'calendar.read': (input: { from: Day; to: Day }) => Outside;

  /**
   * Each entry shows from its day and time until the next one. With none the widget shows only the name. A tap on it opens
   * `focus://open`, and its key for a thought `focus://open?screen=capture`.
   */
  'widget.set': (input: { entries: WidgetEntry[] }) => void;
  /**
   * Shows the timer on the Lock Screen and rings at the moment `endsAt`, in place of any timer before. It rings also when
   * nothing can be shown there, as for a timer that ends before it starts. `ring` holds the words; its own day and time do not
   * count, and it is null while the phone may not ring. From `endsAt` on the Lock Screen says “Time is up” by itself, because the
   * page may be closed. The page hides that as it opens. When nobody opens the app, iOS takes it away some hours later, twelve
   * after the start at the latest.
   */
  'timer.show': (input: { title: string; step: string; startsAt: string; endsAt: string; ring: Ping | null }) => void;
  /**
   * Takes the timer from the Lock Screen, and its ring back unless it is due within two seconds or has rung: then the timer
   * ran out, and it rings.
   */
  'timer.hide': () => void;

  /** The app's settings and a half typed thought, kept outside the notes; null before anything was saved. */
  'settings.load': () => string | null;
  /** Comes with every letter of that thought, too. */
  'settings.save': (input: { text: string }) => void;

  /** Hands a file to the share sheet, and answers once the sheet has gone: whether the file went anywhere. */
  'copy.share': (input: { name: string; text: string }) => boolean;
  /** The text of a file the person picks; null when they changed their mind. */
  'copy.pick': () => string | null;

  /** A light tap, felt and not heard. */
  'phone.feel': (input: { what: 'tick' | 'win' }) => void;
  /**
   * For a field that nobody has touched, as after an address. WebKit shows the keyboard only for one that is focused in answer to
   * a touch, or while a script of the shell runs. So the phone tells the page `keyboard`, and the telling is such a script.
   */
  'phone.keyboard': () => void;
  /** Opens the phone's own page of settings for the app. */
  'phone.openSettings': () => void;
  /**
   * The colour behind the page, as `#RRGGBB`, and whether it is dark. The phone's clock, its keyboard and its sheets go by that,
   * or by the phone's own light and dark while the look of the page `follows` those.
   */
  'phone.dress': (input: { ground: string; dark: boolean; follows: boolean }) => void;
}

export type PhoneCall = keyof PhoneCalls;

/**
 * What the phone tells the page, by calling `window.focusFromPhone(news)`. Nothing is told before the page has finished
 * loading; what came earlier is told then, in the order it came.
 */
export type PhoneNews =
  /** An address opened the app: `focus://open`, alone or with `capture=` and a thought to save, `screen=day` or `screen=capture`. */
  | { name: 'opened'; url: string }
  /**
   * The app is back on the screen from the background, not from behind a question of the phone's. Right before this come the
   * `filesChanged` of all that changed while it was away.
   */
  | { name: 'front' }
  /** Something else than the page changed these notes, brought them or took them away. What happens together is told together. */
  | { name: 'filesChanged'; paths: string[] }
  /** There is something new in `pings.pressed`. */
  | { name: 'pressed' }
  /** The answer to `phone.keyboard`. The page focuses its field before it waits for anything, or no keyboard comes. */
  | { name: 'keyboard' };

export interface Phone {
  ask<Name extends PhoneCall>(name: Name, ...input: Parameters<PhoneCalls[Name]>): Promise<ReturnType<PhoneCalls[Name]>>;
  listen(hear: (news: PhoneNews) => void): void;
}
