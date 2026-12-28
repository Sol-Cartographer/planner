/** Puts the app together for one phone and one element of a page. */

import { render } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

import { version } from '../../manifest.json';
import { App } from '../ui/App.tsx';
import { shownThemeId, themeColours } from '../ui/appearance.ts';
import { useSession } from '../ui/calm/model.ts';
import { drawKeepingKeyboard } from '../ui/keyboard.ts';
import { isDark } from '../ui/madethemes.ts';
import { MATCH_THEME_ID } from '../ui/themes.ts';
import { AppSettings } from './AppSettings.tsx';
import { News } from './news.ts';
import { OutOfReach } from './OutOfReach.tsx';
import type { Phone, PhoneNews } from './phone.ts';
import { PhoneApp } from './phoneapp.ts';
import { PingQuestion } from './PingQuestion.tsx';

/** How often the app keeps up with the clock. */
const BEAT_MS = 30_000;

export async function start(phone: Phone, element: HTMLElement, now = () => new Date()): Promise<void> {
  // What opened the app may be told before there is anything here to hear it.
  const early: PhoneNews[] = [];
  phone.listen((news) => early.push(news));

  const darkOutside = matchMedia('(prefers-color-scheme: dark)');
  const app = await PhoneApp.begin({ phone, now, version, isDark: () => darkOutside.matches });
  const { session } = app;
  // The session is the key, so that nothing typed about a task stays on the screen for the notes of another folder.
  const page = () => render(<Page key={app.session} app={app} isFirst={app.session === session} />, element);
  app.draw = () => drawKeepingKeyboard(page);
  darkOutside.addEventListener('change', app.draw);
  app.draw();

  const news = new News(app, isTyping);
  const opened = news.begin();
  const hear = (piece: PhoneNews): void => {
    if (piece.name === 'keyboard') takeKeyboard();
    else void news.hear(piece);
  };
  phone.listen(hear);
  early.forEach(hear);
  // The page gets lower as the keyboard comes, and the field that it came for may be further down by then.
  window.addEventListener('resize', () => document.activeElement?.scrollIntoView({ block: 'nearest' }));
  setInterval(() => void news.beat(), BEAT_MS);
  await opened;
}

/** Whether the keyboard is in a field that something is written in. */
function isTyping(): boolean {
  return document.activeElement?.matches('[type="text"], [type="date"], [type="time"], textarea') ?? false;
}

/** Focuses the field for a thought anew. By the rules of the web `focus` alone does nothing for one that has the caret already. */
function takeKeyboard(): void {
  const field = document.querySelector<HTMLElement>('#focus-capture-input');
  field?.blur();
  field?.focus();
}

/** `isFirst` is false for the notes of a folder that was picked since. */
function Page({ app, isFirst }: { app: PhoneApp; isFirst: boolean }) {
  const { phone, session, settings } = app;
  const { look, phase, sheet } = useSession(session);
  const around = session.surroundings;
  const colours = themeColours(shownThemeId(look, around), look, around);
  const { ground } = colours;
  const dark = isDark(colours);
  const follows = look.darkTheme !== '' || look.theme === MATCH_THEME_ID;
  const page = useRef<HTMLDivElement>(null);

  // The page for the notes of another folder is a new one, and the keyboard would be left nowhere.
  useLayoutEffect(() => page.current?.querySelector<HTMLElement>('.focus__scroll')?.focus({ preventScroll: true }), []);
  useEffect(() => void phone.ask('phone.dress', { ground, dark, follows }), [ground, dark, follows]);
  useEffect(() => {
    if (phase === 'won') void phone.ask('phone.feel', { what: 'win' });
  }, [phase]);
  const feelTick = ({ target }: Event) => {
    if (target instanceof HTMLInputElement && target.type === 'checkbox') void phone.ask('phone.feel', { what: 'tick' });
  };

  return (
    <div ref={page} class="app" data-first={isFirst} style={{ background: ground }} onChange={feelTick}>
      <App session={session} hardStop={settings.hardStop} page={document}>
        <OutOfReach app={app} />
        <PingQuestion app={app} />
        {sheet === 'settings' && <AppSettings app={app} />}
      </App>
    </div>
  );
}
