import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { render } from 'preact';

import type { Allowed } from '../../src/app/phone.ts';
import { PretendPhone } from '../../src/app/pretendphone.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { handsOn } from '../ui/drawn.ts';
import { TestElement, TestPage } from '../ui/page.ts';
import { NOON, settle } from '../ui/sessions.ts';

const { start } = await import('../../src/app/start.tsx');

const shown: TestElement[] = [];

/** The app as it is on the screen of this phone. */
async function show(phone: PretendPhone) {
  const page = new TestPage();
  Object.assign(globalThis, { document: page });
  const element = page.body.insertBefore(new TestElement('div', page), null);
  shown.push(element);
  await start(phone, element as unknown as HTMLElement, () => NOON);
  await settle();
  return { page, ...handsOn(element) };
}

describe('the page of the app', () => {
  // It keeps up with the clock for as long as it is there, and the test run would never end.
  beforeEach(() => {
    mock.timers.enable({ apis: ['setInterval'] });
    Object.assign(globalThis, { matchMedia: () => new EventTarget() });
  });

  afterEach(() => {
    for (const element of shown.splice(0)) render(null, element as unknown as Element);
    mock.timers.reset();
  });

  it('saves what is typed when it is hidden, because the phone may end it from there', async () => {
    const phone = new PretendPhone(new MemoryFiles({ 'tasks/Call mum.md': '' }));
    const { page, press, type } = await show(phone);
    await press('Edit this card');
    await type('focus-edit-title', 'Call Ana');
    page.hide();
    await settle();
    assert.match(phone.files.texts.get('tasks/Call mum.md') ?? '', /^title: Call Ana$/m);
  });

  /** Opens the settings, which are one press further than the Look sheet. */
  async function openSettings(phone: PretendPhone, showsCalendar: boolean, calendarAllowed: Allowed) {
    Object.assign(phone, { calendarAllowed, settings: JSON.stringify({ showsCalendar }) });
    const { press } = await show(phone);
    for (const words of ['Look', 'More settings']) await press(words);
    return press;
  }

  it('has the person choose their calendars in its settings', async () => {
    const phone = new PretendPhone();
    const press = await openSettings(phone, true, 'yes');
    await press('Choose calendars');
    assert.ok(phone.asked.includes('calendar.choose'));
  });

  for (const [why, showsCalendar, allowed] of [['is not shown', false, 'yes'], ['may not be read', true, 'no']] as const) {
    it(`offers no choice of calendars while the calendar ${why}`, async () => {
      const press = await openSettings(new PretendPhone(), showsCalendar, allowed);
      await assert.rejects(press('Choose calendars'), /There is no/);
    });
  }
});
