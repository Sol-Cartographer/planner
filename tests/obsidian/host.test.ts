import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { addDays } from '../../src/core/dates.ts';
import { Notice, network } from './obsidian.ts';
import { loadPlugin, settled } from './plugin.ts';

const NOW = new Date('2026-12-15T13:59:40');
const ADDRESS = 'https://example.com/private-key/basic.ics';
const CALENDAR = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:1
SUMMARY:Secret dinner
DTSTART:20261215T141000
DTEND:20261215T150000
END:VEVENT
END:VCALENDAR`;

describe('a connected calendar', () => {
  it('is read once the settings page is left, and never asked for by half an address', async () => {
    mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW });
    const { run, page, session } = await loadPlugin();
    await run('Open');
    network.set(ADDRESS, CALENDAR);
    page.open();
    page.type('Addresses', ADDRESS.slice(0, -5));
    mock.timers.tick(30_000);
    await settled();
    assert.equal(session().getState().unreadCalendars, 0);

    page.type('Addresses', ADDRESS);
    await page.leave();
    assert.deepEqual(session().getState().outside.appointments.map(({ title }) => title), ['Secret dinner']);
  });

  it('leaves nothing of itself in a note, a notice or the console, also when one cannot be read', async () => {
    mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW });
    const written: unknown[] = [];
    for (const method of ['log', 'info', 'warn', 'error'] as const) mock.method(console, method, (...words: unknown[]) => written.push(words));
    network.set(ADDRESS, CALENDAR);
    const { run, app, session } = await loadPlugin({ 'Focus/tasks/Call mum.md': '' }, { calendars: `${ADDRESS}\n${ADDRESS}?gone` });
    await run('Open the day');
    mock.timers.tick(30_000);
    await settled();
    mock.restoreAll();

    const { outside, unreadCalendars } = session().getState();
    assert.deepEqual([outside.appointments.length, unreadCalendars], [1, 1]);
    assert.doesNotMatch(JSON.stringify([...app.vault.texts, ...Notice.told, ...written]), /Secret dinner|private-key/);
  });
});

describe('the way back to the note a task was sent from', () => {
  async function goBack(link: string, texts: Record<string, string>) {
    const { app, run, session } = await loadPlugin({ 'Focus/tasks/Call mum.md': `---\nsource: "[[${link}]]"\n---\n`, ...texts });
    await run('Open');
    session().openSource(session().card!.task);
    await settled();
    return app;
  }

  for (const [what, link] of [
    ['the path Focus wrote', 'Diary/Monday.md'],
    ['its name alone, which Obsidian may leave of that', 'Monday'],
    ['a path that starts at the task’s own note', '../../Diary/Monday'],
  ] as const) {
    it(`is found by ${what}`, async () => {
      const { workspace } = await goBack(link, { 'Diary/Monday.md': '' });
      assert.equal(workspace.leaves[1]?.file, 'Diary/Monday.md');
    });
  }

  it('makes no new note when that one is gone, and says so', async () => {
    const { workspace } = await goBack('Diary/Monday.md', {});
    assert.equal(workspace.leaves.length, 1);
    assert.deepEqual(Notice.told, ['The note this came from is not there any more.']);
  });
});

describe('the way to Focus’s own settings', () => {
  it('opens its page', async () => {
    const { run, app, session } = await loadPlugin();
    const opened: string[] = [];
    app.setting = { open: () => opened.push('settings'), openTabById: (id) => opened.push(id) };
    await run('Open');
    session().connectCalendar();
    assert.deepEqual(opened, ['settings', 'focus']);
    assert.deepEqual(Notice.told, []);
  });

  it('says where the page is when Obsidian does not open it', async () => {
    const { run, session } = await loadPlugin();
    await run('Open');
    session().connectCalendar();
    assert.match(Notice.told[0] ?? '', /choose Focus under “Community plugins”/);
  });
});

describe('the hours that may be planned', () => {
  it('begin at the usual hour when the setting is no time of day', async () => {
    const { run, session } = await loadPlugin({}, { dayStart: 'eight', hardStop: '12:00' });
    await run('Open');
    const tomorrow = session().day.rows(addDays(session().getState().today, 1));
    assert.deepEqual(tomorrow, [{ kind: 'free', start: 8 * 60, end: 12 * 60 }]);
  });
});
