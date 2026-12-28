import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { render } from 'preact';

import { settingsFrom } from '../../src/app/appsettings.ts';
import type { Allowed } from '../../src/app/phone.ts';
import { PretendPhone } from '../../src/app/pretendphone.ts';
import type { LayoutId } from '../../src/settings.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { LAYOUTS } from '../../src/ui/layouts.ts';
import { handsOn } from '../ui/drawn.ts';
import { TestElement, TestPage } from '../ui/page.ts';
import { NOON, settle } from '../ui/sessions.ts';
import { outOfReach } from './apps.ts';

const { start } = await import('../../src/app/start.tsx');

/** Longer than it takes until what is typed is saved. */
const A_MOMENT_MS = 1000;

const HALF_A_MINUTE_MS = 30 * 1000;

const shown: TestElement[] = [];

/** The app as it is on the screen of this phone. */
async function show(phone: PretendPhone) {
  const page = new TestPage();
  const window = new EventTarget();
  Object.assign(globalThis, { document: page, window });
  const element = page.body.insertBefore(new TestElement('div', page), null);
  shown.push(element);
  await start(phone, element as unknown as HTMLElement, () => NOON);
  await settle();
  return { page, window, text: () => element.textContent, ...handsOn(element) };
}

// The app keeps up with the clock for as long as it is there, and the test run would never end.
beforeEach(() => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  Object.assign(globalThis, { matchMedia: () => new EventTarget() });
});

afterEach(() => {
  for (const element of shown.splice(0)) render(null, element as unknown as Element);
  mock.timers.reset();
});

it('the planner is on the screen before the phone has said what it allows', { timeout: 1000 }, async () => {
  const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
  phone.before = (name) => (name.endsWith('.allowed') ? new Promise(() => {}) : undefined);
  const { text } = await show(phone);
  assert.match(text(), /Call mum/);
});

it('“Not now” takes the question about pings away', async () => {
  const { press, text } = await show(new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' })));
  assert.match(text(), /May Focus ring/);
  await press('Not now');
  assert.doesNotMatch(text(), /May Focus ring/);
});

it('a folder out of reach is said to be so, with the way to the settings, until a try finds it', async () => {
  const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
  outOfReach(phone);
  const { press, text } = await show(phone);
  assert.match(text(), /Your notes cannot be reached just now/);
  await press('Settings');
  assert.match(text(), /Choose another folder/);

  phone.files.before = () => {};
  mock.timers.tick(HALF_A_MINUTE_MS);
  await settle();
  assert.match(text(), /Call mum/);
  assert.doesNotMatch(text(), /cannot be reached/);
});

describe('the page of the app', () => {
  const saves: [string, (page: TestPage) => void][] = [
    ['it is hidden, because the phone may end it from there', (page) => page.hide()],
    ['the person pauses, because the phone may end it at any time', () => mock.timers.tick(A_MOMENT_MS)],
  ];
  for (const [when, act] of saves) {
    it(`saves what is typed when ${when}`, async () => {
      const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
      const { page, press, type } = await show(phone);
      await press('Edit this card');
      await type('focus-edit-title', 'Call Ana');
      act(page);
      await settle();
      assert.match(phone.files.texts.get('tasks/Call mum.md') ?? '', /^title: Call Ana$/m);
    });
  }

  it('puts nothing that could not be saved into the task of the same name in another folder', async () => {
    const phone = new PretendPhone(new MemoryFiles({ 'tasks/Tax.md': '' }));
    phone.folderToPick = { name: 'Vault', files: new MemoryFiles({ 'tasks/Tax.md': '' }) };
    const { press, type, field } = await show(phone);
    phone.files.before = () => {
      throw new Error('The folder is not there.');
    };
    await press('Edit this card');
    await type('focus-edit-title', 'Tax, all of it');
    for (const words of ['Done', 'Look', 'More settings', 'Choose another folder', 'Edit this card']) await press(words);
    assert.equal(field('focus-edit-title').value, 'Tax');
  });

  /** Opens the settings, which are one press further than the Look sheet. */
  async function openSettings(phone: PretendPhone) {
    const hands = await show(phone);
    for (const words of ['Look', 'More settings']) await hands.press(words);
    return hands;
  }

  const withCalendar = (showsCalendar: boolean, calendarAllowed: Allowed) =>
    Object.assign(new PretendPhone(), { calendarAllowed, settings: JSON.stringify({ showsCalendar }) });

  it('has the person choose their calendars in its settings', async () => {
    const phone = withCalendar(true, 'yes');
    const { press } = await openSettings(phone);
    await press('Choose calendars');
    assert.ok(phone.asked.includes('calendar.choose'));
  });

  for (const [why, showsCalendar, allowed] of [['is not shown', false, 'yes'], ['may not be read', true, 'no']] as const) {
    it(`offers no choice of calendars while the calendar ${why}`, async () => {
      const { press } = await openSettings(withCalendar(showsCalendar, allowed));
      await assert.rejects(press('Choose calendars'), /There is no/);
    });
  }

  for (const [words, call] of [
    ['Choose calendars', 'calendar.choose'],
    ['Choose another folder', 'folder.pick'],
    ['Save a copy', 'copy.share'],
    ['Bring one back', 'copy.pick'],
  ] as const) {
    it(`opens one sheet at a double tap on “${words}”, and another once that has gone`, async () => {
      const phone = withCalendar(true, 'yes');
      const { press } = await openSettings(phone);
      let close = () => {};
      phone.before = (name) => (name === call ? new Promise<void>((done) => (close = done)) : undefined);
      const opened = () => phone.asked.filter((name) => name === call).length;
      for (let tap = 0; tap < 2; tap += 1) await press(words);
      assert.equal(opened(), 1);
      close();
      await settle();
      await press(words);
      assert.equal(opened(), 2);
    });
  }

  it('has the person set the time of the word a day in its settings', async () => {
    const phone = Object.assign(new PretendPhone(), { pingsAllowed: 'yes' });
    const { type } = await openSettings(phone);
    await type('focus-daily-word', '08:30');
    assert.equal(settingsFrom(phone.settings).dailyWordAt, '08:30');
  });

  it('asks for no such time before it may ring', async () => {
    const { field } = await openSettings(new PretendPhone());
    assert.throws(() => field('focus-daily-word'), /There is no/);
  });
});

for (const [typed, minutes] of [['12', 12], ['', 5]] as const) {
  it(`Start runs ${minutes} minutes once “${typed}” is typed in the settings, and the card says so at once`, async () => {
    const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
    phone.settings = JSON.stringify({ startMinutes: 30 });
    const { press, type, text } = await show(phone);
    for (const words of ['Look', 'More settings']) await press(words);
    await type('Another number of minutes', typed);
    assert.match(text(), new RegExp(`Start${minutes} minutes, then you may stop`));
    assert.equal(settingsFrom(phone.settings).startMinutes, minutes);
  });
}

it('“Keep going” runs as long as is typed in the settings, until it is left to grow again', async () => {
  const phone = new PretendPhone();
  const { press, field } = await show(phone);
  for (const words of ['Look', 'More settings']) await press(words);
  const keepGoing = handsOn(field('Keep going runs for'));
  await keepGoing.type('Another number of minutes', '12');
  assert.equal(settingsFrom(phone.settings).keepGoingMinutes, 12);
  await keepGoing.press('Grows with you');
  assert.equal(settingsFrom(phone.settings).keepGoingMinutes, null);
});

for (const [look, dark, follows, why] of [
  [{ theme: 'graphite' }, true, false, 'is always dark'],
  [{ theme: 'alabaster' }, false, false, 'is always light'],
  [{ theme: 'alabaster', darkTheme: 'graphite' }, false, true, 'has a second theme for the dark'],
  [{ theme: 'match' }, false, true, 'takes the colours round it'],
] as const) {
  it(`the phone hears whether its keyboard goes with the page or with the phone: a look that ${why}`, async () => {
    const phone = Object.assign(new PretendPhone(), { settings: JSON.stringify({ look }) });
    await show(phone);
    assert.deepEqual([phone.dressed?.dark, phone.dressed?.follows], [dark, follows]);
  });
}

describe('the field for a thought', () => {
  it('gets the phone’s keyboard while the phone still speaks, because a moment later none would come', async () => {
    const phone = new PretendPhone();
    const { field } = await show(phone);
    phone.tell({ name: 'opened', url: 'focus://open?screen=capture' });
    await settle();
    let times = 0;
    field('focus-capture-input').addEventListener('focus', () => (times += 1));
    phone.tell({ name: 'keyboard' });
    assert.equal(times, 1);
  });

  it('is brought into view once the keyboard has made the page lower', async () => {
    const { press, field, window } = await show(new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' })));
    await press('Capture');
    let times = 0;
    field('focus-capture-input').scrollIntoView = () => (times += 1);
    window.dispatchEvent(new Event('resize'));
    assert.equal(times, 1);
  });

  it('needs no word of the phone’s after a touch', async () => {
    const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
    const { press } = await show(phone);
    await press('Capture');
    assert.ok(!phone.asked.includes('phone.keyboard'));
  });
});

describe('where there is no Obsidian', () => {
  const showSentTask = (layout: LayoutId = 'instrument') => {
    const phone = new PretendPhone(new MemoryFiles({ 'tasks/Check the lease.md': '---\nsource: Projects/Flat.md\n---\n' }));
    phone.settings = JSON.stringify({ look: { layout } });
    return show(phone);
  };

  it('a task’s name leads to what can be changed about the task, and there is no key to its note', async () => {
    const { press, field, text } = await showSentTask();
    await press('Check the lease');
    assert.equal(field('focus-edit-title').value, 'Check the lease');
    assert.doesNotMatch(text(), /Open the note/);
  });

  for (const { id } of LAYOUTS) {
    it(`no key leads to the note a task was sent from: ${id}`, async () => {
      const { text } = await showSentTask(id);
      assert.match(text(), /Check the lease/);
      assert.doesNotMatch(text(), /Flat/);
    });
  }

  it('the app says itself when it rings', async () => {
    const { press, text } = await showSentTask();
    await press('Full');
    assert.match(text(), /To allow it, go to Look, then More settings/);
    assert.doesNotMatch(text(), /Obsidian/);
  });
});
