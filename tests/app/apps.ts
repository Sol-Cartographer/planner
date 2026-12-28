/** The app on a pretended phone, with a clock that is moved by hand. */

import { afterEach } from 'node:test';

import type { AppSettings } from '../../src/app/appsettings.ts';
import { News } from '../../src/app/news.ts';
import { PhoneApp } from '../../src/app/phoneapp.ts';
import { PretendPhone } from '../../src/app/pretendphone.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { NOON, settle } from '../ui/sessions.ts';

const MINUTE_MS = 60 * 1000;

export interface AppOptions {
  notes?: Record<string, string>;
  settings?: Partial<AppSettings>;
  /** Changes the phone before the app begins. */
  prepare?: (phone: PretendPhone) => void;
}

const apps: PhoneApp[] = [];

// A started timer holds an interval, and the test run would never end.
afterEach(() => {
  for (const app of apps.splice(0)) app.session.close();
});

/** An app that has not read the notes yet, on a phone that lets it ring. The word a day is off, because few tests are about it. */
export async function makeApp({ notes = {}, settings = {}, prepare }: AppOptions = {}) {
  const phone = new PretendPhone(new MemoryFiles(notes));
  phone.pingsAllowed = 'yes';
  phone.settings = JSON.stringify({ dailyWord: false, ...settings });
  prepare?.(phone);

  let now = NOON.getTime();
  const hands = { typing: false };
  const app = await PhoneApp.begin({ phone, now: () => new Date(now), isDark: () => true, version: '1.0.0' });
  apps.push(app);
  const news = new News(app, () => hands.typing);
  phone.listen((piece) => {
    // Nothing is drawn here, so there is no field for the keyboard.
    if (piece.name !== 'keyboard') void news.hear(piece);
  });
  return {
    app,
    phone,
    news,
    hands,
    now: () => new Date(now),
    /** Lets time go by on the phone's clock. Nothing in the app moves by itself. */
    pass: (minutes: number) => {
      now += minutes * MINUTE_MS;
      phone.passTo(new Date(now));
    },
    state: () => app.session.getState(),
  };
}

export async function openApp(options: AppOptions = {}) {
  const made = await makeApp(options);
  await made.news.begin();
  await settle();
  return made;
}

/** iCloud has not brought this note down yet: the phone lists it, and can neither read nor write it. */
export const stillInICloud = (note: string) => (phone: PretendPhone): void => {
  phone.files.before = (step, path) => {
    if (step !== 'list' && path === note) throw new Error('It is still in iCloud.');
  };
};

/** Not even the names of the notes can be had. */
export const outOfReach = ({ files }: Pick<PretendPhone, 'files'>): void => {
  files.before = () => {
    throw new Error('The folder is not there.');
  };
};

/** The names of the calls that were made while `action` ran, without those about files. */
export async function callsDuring(phone: PretendPhone, action: () => unknown): Promise<string[]> {
  const before = phone.asked.length;
  await action();
  await settle();
  return phone.asked.slice(before).filter((name) => !name.startsWith('files.'));
}
