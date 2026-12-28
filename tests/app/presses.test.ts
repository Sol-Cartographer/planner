import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PingKey, Press } from '../../src/app/phone.ts';
import { workOff } from '../../src/app/presses.ts';
import type { Ping } from '../../src/core/pings.ts';
import type { Block } from '../../src/core/types.ts';
import { CannotChange } from '../../src/store/store.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import {
  LATER,
  NOON,
  OPENED_TODAY,
  QUICK,
  StubbornStore,
  TOMORROW,
  URGENT,
  minutesBeforeNoon,
  noteOf,
  openSession,
  runIds,
  settle,
} from '../ui/sessions.ts';

const YESTERDAY_EVENING = new Date('2026-12-14T21:00:00');

const block = (taskId: string, time: string): Block => ({ day: TODAY, time, minutes: 30, taskId });

/** The ping that a block of this task has at its start. */
const pingOf = (taskId: string, time = '11:45'): Ping => ({ id: `${taskId} ${time}`, day: TODAY, time, title: '', body: '', taskId });

const press = (taskId: string, key: PingKey, at = NOON, time?: string): Press => ({ ping: pingOf(taskId, time), key, at: at.toISOString() });

/** A session with a run of two, and one task that is not in it. The quick one is on screen. */
const open = (blocks: Block[] = []) => openSession({ tasks: [URGENT, QUICK, LATER], blocks });

/** Works these off at noon, and tells how many are done with. */
async function workOffAtNoon(session: FocusSession, ...presses: Press[]): Promise<number> {
  let count = 0;
  await workOff(presses, session, { now: NOON, done: async () => void (count += 1), ringAgain: () => {} });
  return count;
}

const cardAndPhase = (session: FocusSession) => [session.card?.task.id, session.getState().phase];

it('a tap on a ping brings the task’s card up, and starts nothing', async () => {
  const { session } = await open();
  await workOffAtNoon(session, press('later', 'open'));
  assert.deepEqual(cardAndPhase(session), ['later', 'card']);
});

describe('Start on a ping', () => {
  for (const [minutes, phase, what] of [
    [10, 'running', 'brings the card up and starts its timer'],
    [11, 'card', 'only brings the card up'],
  ] as const) {
    it(`${what} when it was pressed ${minutes} minutes ago`, async () => {
      const { session } = await open();
      await workOffAtNoon(session, press('later', 'start', minutesBeforeNoon(minutes)));
      assert.deepEqual(cardAndPhase(session), ['later', phase]);
    });
  }

  it('changes nothing while another timer runs', async () => {
    const { session } = await open();
    session.start();
    session.setMode('day');
    await settle();
    const before = session.getState();
    await workOffAtNoon(session, press('later', 'start'));
    assert.equal(session.getState(), before);
  });
});

describe('Later on a ping', () => {
  const at = (time: string) => new Date(`${TODAY}T${time}`);

  /** Where the times set aside for the task are after these presses. */
  async function timesAfter(presses: Press[], ...planned: string[]): Promise<string[]> {
    const { session, store } = await open(planned.map((time) => block('later', time)));
    await workOffAtNoon(session, ...presses);
    return (await store.loadBlocks(TODAY, TODAY)).map(({ time }) => time);
  }

  it('moves the time its ping was for, and no other of the same task', async () => {
    assert.deepEqual(await timesAfter([press('later', 'later')], '09:00', '11:45'), ['09:00', '13:00']);
  });

  it('leaves the time where it is when an hour later would be tomorrow', async () => {
    assert.deepEqual(await timesAfter([press('later', 'later', at('23:30'))], '11:45'), ['11:45']);
  });

  it('can be pressed again on the ping that came of it', async () => {
    const twice = [press('later', 'later', at('09:00'), '09:00'), press('later', 'later', at('10:00'), '10:00')];
    assert.deepEqual(await timesAfter(twice, '09:00'), ['11:00']);
  });

  it('moves nothing when no time was set aside for it, as for the word a day, and has it ring again', async () => {
    const { session, store } = await open([block('later', '15:00')]);
    const again: Ping[] = [];
    await workOff([press('later', 'later')], session, { now: NOON, done: async () => {}, ringAgain: (ping) => again.push(ping) });
    assert.deepEqual(again, [{ ...pingOf('later'), time: '13:00' }]);
    assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [block('later', '15:00')]);
  });
});

describe('Not today on a ping', () => {
  it('puts the card on screen away, with the way back', async () => {
    const { session } = await open();
    await workOffAtNoon(session, press('quick', 'notToday'));
    assert.deepEqual(runIds(session), ['urgent']);
    await session.takeBack();
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
  });

  it('puts a task away that is not on screen, and leaves the card there', async () => {
    const { session, store } = await open();
    await workOffAtNoon(session, press('urgent', 'notToday'));
    const { reviewOn, deferrals } = await noteOf(store, 'urgent');
    assert.deepEqual([reviewOn, deferrals, runIds(session)], [TOMORROW, 1, ['quick']]);
  });

  it('means the day it was pressed, so on the next day the task is back', async () => {
    const { session, store } = await open();
    await workOffAtNoon(session, press('quick', 'notToday', YESTERDAY_EVENING));
    assert.equal((await noteOf(store, 'quick')).reviewOn, TODAY);
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
  });
});

describe('a press', () => {
  const doneThen = { comesBack: 'every week', lastDone: `${TODAY}T11:50:00` };
  for (const key of ['open', 'start', 'later', 'notToday'] as const) {
    for (const [how, changes] of [
      ['finished', { done: TODAY }],
      ['done until it comes back', { ...doneThen, reviewOn: '2026-12-22' }],
    ] as const) {
      it(`does nothing for a task that is gone or ${how}, and is done with: ${key}`, async () => {
        const finished = { ...LATER, ...changes };
        const blocks = [block('later', '11:45'), block('gone', '11:45')];
        const { session, store } = await openSession({ tasks: [URGENT, QUICK, finished], blocks });
        const before = session.getState();
        assert.equal(await workOffAtNoon(session, press('later', key), press('gone', key)), 2);
        assert.equal(session.getState(), before);
        assert.deepEqual(await noteOf(store, 'later'), finished);
      });
    }
  }

  it('counts for a task that was done earlier that day and was brought back', async () => {
    const { session } = await openSession({ tasks: [URGENT, QUICK, { ...LATER, ...doneThen }] });
    await workOffAtNoon(session, press('later', 'start'));
    assert.deepEqual(cardAndPhase(session), ['later', 'running']);
  });

  it('is worked off after those that were there before it', async () => {
    const { session } = await open();
    assert.equal(await workOffAtNoon(session, press('quick', 'notToday'), press('later', 'start')), 2);
    assert.deepEqual([runIds(session)[0], session.getState().phase], ['later', 'running']);
  });

  for (const [what, taskId, key] of [
    ['Later', 'later', 'later'],
    ['Not today', 'urgent', 'notToday'],
    ['Not today on the card', 'quick', 'notToday'],
  ] as const) {
    it(`that cannot be saved is not done with, and neither is any after it: ${what}`, async () => {
      const store = new StubbornStore({ tasks: [URGENT, QUICK, LATER], blocks: [block('later', '11:45')], progress: OPENED_TODAY });
      const { session } = await openSession({ store });
      store.refusing = true;
      assert.equal(await workOffAtNoon(session, press(taskId, key), press('later', 'start')), 0);
      assert.equal(session.getState().phase, 'card');
    });
  }

  it('on a note that can never be changed is done with, so that it does not keep back the rest', async () => {
    const { session, store } = await open();
    store.changeTask = () => Promise.reject(new CannotChange());
    assert.equal(await workOffAtNoon(session, press('urgent', 'notToday'), press('later', 'start')), 2);
  });
});
