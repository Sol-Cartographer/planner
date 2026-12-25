import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { render } from 'preact';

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
});
