import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newNote } from '../../src/store/tasknote.ts';
import { START_SECONDS, URGENT, settle } from '../ui/sessions.ts';
import { openApp } from './apps.ts';

const START_MINUTES = START_SECONDS / 60;

/** The app with a timer that runs. */
async function whileRunning() {
  const opened = await openApp({ notes: { 'tasks/urgent.md': newNote(URGENT) } });
  const { session } = opened.app;
  session.start();
  await settle();
  return { ...opened, session, caught: () => session.caughtOnTheWay.map(({ title }) => title) };
}

describe('a thought that comes to the phone in the middle of a step', () => {
  const ways: [string, (phone: Awaited<ReturnType<typeof whileRunning>>['phone']) => void][] = [
    ['is said to it', (phone) => phone.catchThought('Call the bank')],
    ['comes with an address', (phone) => phone.tell({ name: 'opened', url: 'focus://open?capture=Call%20the%20bank' })],
  ];
  for (const [how, come] of ways) {
    it(`leads back to the step, and stands on the win screen, when it ${how}`, async () => {
      const { phone, session, caught } = await whileRunning();
      come(phone);
      await settle();
      assert.equal(session.getState().thoughtsKept, 1);
      await session.didIt();
      assert.deepEqual(caught(), ['Call the bank']);
    });
  }

  it('is not of that stretch when the app hears of it only after the timer has ended, since nobody can say when it came', async () => {
    const { phone, session, pass, caught } = await whileRunning();
    phone.leave();
    phone.catchThought('Call the bank');
    pass(START_MINUTES + 1);
    phone.comeBack();
    await settle();
    session.tick();
    await settle();
    assert.deepEqual([session.getState().phase, caught()], ['won', []]);
    assert.equal(session.getState().tasks.at(-1)?.title, 'Call the bank');
  });
});
