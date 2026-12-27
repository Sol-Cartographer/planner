import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PretendPhone } from '../../src/app/pretendphone.ts';
import type { Ping } from '../../src/core/pings.ts';
import { newNote } from '../../src/store/tasknote.ts';
import { NOON, URGENT, settle } from '../ui/sessions.ts';
import { makeApp, openApp, stillInICloud } from './apps.ts';

/** How Focus is opened once the timer has rung. The page cannot tell the card on the Lock Screen from the icon. */
const WAYS: [string, (phone: PretendPhone, ring: Ping) => void][] = [
  ['its ring', (phone, ring) => phone.press(ring, 'open', NOON)],
  ['its card or the icon', (phone) => phone.comeBack()],
];

/** Somebody has pressed Start and put the phone away. */
async function startAndLeave() {
  const opened = await openApp({ notes: { 'tasks/urgent.md': newNote(URGENT) } });
  opened.app.session.start();
  await settle();
  opened.phone.leave();
  return { ...opened, ring: opened.phone.timer?.ring as Ping };
}

/** The same phone an hour later. iOS has ended the app, so the page is a new one. `change` comes before that has loaded. */
async function openAnew(change: (phone: PretendPhone, ring: Ping) => void) {
  const { phone, ring } = await startAndLeave();
  const later = await makeApp({
    notes: Object.fromEntries(phone.files.texts),
    prepare: (same) => {
      same.timer = phone.timer;
      change(same, ring);
    },
  });
  later.pass(60);
  await later.news.begin();
  await settle();
  return later;
}

describe('a timer that ended an hour ago is not on the Lock Screen while Focus asks about it', () => {
  for (const [way, open] of WAYS) {
    it(`opened by ${way}`, async () => {
      const { app, phone, ring, pass, state } = await startAndLeave();
      pass(60);
      open(phone, ring);
      app.session.tick();
      await settle();
      assert.deepEqual([state().phase, phone.timer], ['asked', null]);
    });

    it(`opened by ${way}, after iOS had ended the app`, async () => {
      const { phone, state } = await openAnew(open);
      assert.deepEqual([state().phase, phone.timer], ['asked', null]);
    });
  }

  it('opened after iOS had ended the app, while another note cannot be read', async () => {
    const { phone, state } = await openAnew(stillInICloud('plan.md'));
    assert.deepEqual([state().phase, phone.timer], ['asked', null]);
  });
});
