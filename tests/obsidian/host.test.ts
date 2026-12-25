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
  it('is read once the settings page is left, not while its address is typed', async () => {
    mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW });
    const { run, plugin, told, session } = await loadPlugin();
    const titles = () => session().getState().outside.appointments.map(({ title }) => title);
    await run('Open');
    network.set(ADDRESS, CALENDAR);
    await plugin.updateSettings((settings) => (settings.calendars = ADDRESS));
    await settled();
    assert.deepEqual(titles(), []);
    told.settingTabs[0]?.hide();
    await settled();
    assert.deepEqual(titles(), ['Secret dinner']);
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
