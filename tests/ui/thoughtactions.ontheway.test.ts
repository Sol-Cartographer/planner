import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { FocusSession } from '../../src/ui/session.ts';
import { slowAssistant } from './assistants.ts';
import { PACKING, START_SECONDS, URGENT, openSession, settle } from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

type Opened = Awaited<ReturnType<typeof openSession>>;

const LONG_AWAY = START_SECONDS + 60 * 60;

/** A session whose timer runs on its first card. */
async function whileRunning(options: SessionOptions = { tasks: [URGENT] }): Promise<Opened> {
  const opened = await openSession(options);
  opened.session.start();
  await settle();
  return opened;
}

describe('a thought kept in the middle of a step', () => {
  /** Has the phone write a thought into the tray, as it does with one that was said to it. */
  const sayToPhone = async ({ session, store }: Opened, thought: string) => {
    await store.addToTray(thought);
    await session.readTray();
    await session.sortTray();
  };
  const ways: [string, (opened: Opened) => Promise<unknown>, SessionOptions?][] = [
    ['typed', ({ session }) => session.capture('Buy stamps')],
    ['handed to an assistant that is still busy with it', ({ session }) => session.capture('stamps!!'), { assistant: slowAssistant().assistant }],
    ['said to a phone', (opened) => sayToPhone(opened, 'Buy stamps')],
  ];
  for (const [how, keep, options] of ways) {
    it(`leads back to that step when it was ${how}, and changes nothing else on the card`, async () => {
      const opened = await whileRunning({ tasks: [URGENT], ...options });
      const { session } = opened;
      session.openSheet('capture');
      await keep(opened);
      session.closeSheet();
      const { thoughtsKept, phase, sheet } = session.getState();
      assert.deepEqual({ thoughtsKept, phase, sheet }, { thoughtsKept: 1, phase: 'running', sheet: null });
      assert.deepEqual([session.card?.task.id, session.card?.step], ['urgent', 'Open the file.']);
    });
  }

  it('goes on leading back once the assistant has answered', async () => {
    const { assistant, answer } = slowAssistant();
    const { session } = await whileRunning({ tasks: [URGENT], assistant });
    await session.capture('stamps!!');
    await answer('Buy stamps');
    assert.equal(session.getState().thoughtsKept, 1);
  });

  it('leads back anew each time, and not for an empty field', async () => {
    const { session } = await whileRunning();
    for (const thought of ['Buy stamps', '  ', 'Call mum']) await session.capture(thought);
    assert.equal(session.getState().thoughtsKept, 2);
  });

  const ends: [string, (session: FocusSession) => unknown][] = [
    ['the next step comes up', (session) => session.minis.tick('packing', 1, true)],
    ['the step is made smaller', (session) => session.stuck('tooBig')],
    ['another card comes up', (session) => session.another()],
    ['the timer is won', (session) => session.didIt()],
  ];
  for (const [when, act] of ends) {
    it(`no longer leads back once ${when}`, async () => {
      const { session } = await whileRunning({ tasks: [PACKING, URGENT] });
      await session.capture('Buy stamps');
      await act(session);
      assert.equal(session.getState().thoughtsKept, 0);
    });
  }

  it('does not lead back to the same step in the next stretch', async () => {
    const { session } = await whileRunning();
    await session.capture('Buy stamps');
    await session.didIt();
    await session.keepGoing();
    assert.equal(session.getState().thoughtsKept, 0);
  });

  it('leads nowhere while no timer runs, or when one has ended that nobody has looked at since', async () => {
    const { session, clock } = await openSession({ tasks: [URGENT] });
    await session.capture('Buy stamps');
    assert.equal(session.getState().thoughtsKept, 0);
    session.start();
    clock.advance(LONG_AWAY);
    await session.capture('Call mum');
    assert.equal(session.getState().thoughtsKept, 0);
  });
});
