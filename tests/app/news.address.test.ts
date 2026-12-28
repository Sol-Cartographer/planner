import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { settingsFrom } from '../../src/app/appsettings.ts';
import type { PhoneCall } from '../../src/app/phone.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { settle } from '../ui/sessions.ts';
import { makeApp, openApp, outOfReach } from './apps.ts';

describe('an address that opened the app', () => {
  const follow = async (address: string) => {
    const opened = await openApp({ notes: { 'tasks/Call mum.md': '' } });
    opened.app.session.setMode('full');
    opened.phone.tell({ name: 'opened', url: address });
    await settle();
    return opened;
  };

  for (const [address, mode, sheet] of [
    ['focus://open', 'calm', null],
    ['focus://open?screen=day', 'day', null],
    ['focus://open?screen=capture', 'calm', 'capture'],
    ['focus://open?screen=night', 'calm', null],
  ] as const) {
    it(`${address} shows ${sheet ? 'where a thought is caught' : mode === 'day' ? 'the day' : 'the card'}`, async () => {
      const { state } = await follow(address);
      assert.deepEqual([state().mode, state().sheet], [mode, sheet]);
    });
  }

  it('leads to the card when the day is switched off', async () => {
    const parts = { ...DEFAULT_SETTINGS.look.parts, day: false };
    const { phone, state } = await openApp({ settings: { look: { ...DEFAULT_SETTINGS.look, parts } } });
    phone.tell({ name: 'opened', url: 'focus://open?screen=day' });
    await settle();
    assert.equal(state().mode, 'calm');
  });

  it('hands over a thought, which becomes a task', async () => {
    const { state } = await follow('focus://open?capture=Call%20Sam%20%26%20Ines');
    assert.equal(state().tasks.at(-1)?.title, 'Call Sam & Ines');
  });

  it('has the phone keep the words of a thought as soon as it comes, also while the notes are still being read', async () => {
    const { phone, news } = await makeApp();
    phone.before = (name) => (name.startsWith('files.') ? new Promise(() => {}) : undefined);
    void news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    assert.equal(settingsFrom(phone.settings).draft, 'Call Sam');
  });

  const phoneIsFull = (name: PhoneCall) => {
    if (name === 'files.swap') throw new Error('The phone is full.');
  };

  it('shows a thought that could not be saved where it can be saved again', async () => {
    const { phone, state } = await openApp();
    phone.before = phoneIsFull;
    phone.tell({ name: 'opened', url: 'focus://open?screen=day&capture=Call%20Sam' });
    await settle();
    const { mode, sheet, draft } = state();
    assert.deepEqual({ mode, sheet, draft }, { mode: 'calm', sheet: 'capture', draft: 'Call Sam' });
  });

  for (const [what, address, before] of [
    ['asks for the field for a thought', 'focus://open?screen=capture', () => {}],
    ['brings a thought that cannot be saved', 'focus://open?capture=Call%20Sam', phoneIsFull],
  ] as const) {
    it(`has the phone show its keyboard when it ${what}, because nobody has touched the field`, async () => {
      const { phone } = await openApp();
      phone.before = before;
      phone.tell({ name: 'opened', url: address });
      await settle();
      assert.ok(phone.asked.includes('phone.keyboard'));
    });
  }

  it('leads nowhere while the folder is out of reach, and its thought is kept', async () => {
    const { phone, news, state } = await makeApp({ prepare: outOfReach });
    await news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    assert.deepEqual([state().sheet, state().draft], [null, 'Call Sam']);
  });

  it('shows that thought once the folder is found', async () => {
    const { phone, news, state } = await makeApp({ prepare: outOfReach });
    await news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    phone.files.before = () => {};
    await news.beat();
    assert.deepEqual([state().sheet, state().draft], ['capture', 'Call Sam']);
  });

  it('shows nothing over the settings when the folder is found while they are open', async () => {
    const { app, phone, news, state } = await makeApp({ prepare: outOfReach });
    await news.begin();
    phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20Sam' });
    await settle();
    app.session.openSheet('settings');
    phone.files.before = () => {};
    await news.beat();
    assert.equal(state().sheet, 'settings');
  });
});
