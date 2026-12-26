import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newNote } from '../../src/store/tasknote.ts';
import { URGENT, settle } from '../ui/sessions.ts';
import { openApp } from './apps.ts';

/** The app with a timer that runs. */
async function whileRunning() {
  const opened = await openApp({ notes: { 'tasks/urgent.md': newNote(URGENT) } });
  const { session } = opened.app;
  session.start();
  await settle();
  return { ...opened, session };
}

describe('a thought that comes to the phone in the middle of a step', () => {
  const ways: [string, (phone: Awaited<ReturnType<typeof whileRunning>>['phone']) => void][] = [
    ['is said to it', (phone) => phone.catchThought('Call the bank')],
    ['comes with an address', (phone) => phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20the%20bank' })],
  ];
  for (const [how, come] of ways) {
    it(`leads back to the step when it ${how}`, async () => {
      const { phone, session } = await whileRunning();
      come(phone);
      await settle();
      assert.equal(session.getState().thoughtsKept, 1);
    });
  }
});
