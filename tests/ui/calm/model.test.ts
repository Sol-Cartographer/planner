import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import type { Progress, Task } from '../../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../../src/settings.ts';
import type { LayoutId } from '../../../src/settings.ts';
import { MemoryStore } from '../../../src/store/memory.ts';
import { emptyMessage, primaryKind, smallKeys } from '../../../src/ui/calm/model.ts';
import { FocusSession } from '../../../src/ui/session.ts';
import { TODAY, makeTask } from '../../helpers.ts';

const OPENED_TODAY: Progress = { timber: 0, stone: 0, lastOpened: TODAY, energy: 'normal', energyDay: TODAY, comebackPaid: true };

const URGENT = makeTask({ id: 'urgent', title: 'Urgent', due: TODAY });
const QUICK = makeTask({ id: 'quick', title: 'Quick', minutes: 5 });
const LATER = makeTask({ id: 'later', title: 'Later', minutes: 60 });

const sessions: FocusSession[] = [];

/** An opened session over the given tasks, at noon on `TODAY`, drawn in the given design. */
async function openSession(options: { tasks?: Task[]; tray?: string[]; layout?: LayoutId } = {}): Promise<FocusSession> {
  const store = new MemoryStore({ tasks: options.tasks ?? [], tray: options.tray ?? [], progress: OPENED_TODAY });
  const session = new FocusSession(
    store,
    {
      now: () => new Date(`${TODAY}T12:00:00`),
      notify: () => undefined,
      openTask: () => undefined,
      openNote: () => undefined,
      saveLook: () => undefined,
      assistant: () => null,
    },
    { ...DEFAULT_SETTINGS.look, layout: options.layout ?? DEFAULT_SETTINGS.look.layout },
  );
  sessions.push(session);
  await session.open();
  return session;
}

// A started timer holds an interval; closing every session lets the test run end.
afterEach(() => {
  for (const session of sessions.splice(0)) session.close();
});

const keysOf = (session: FocusSession) => smallKeys(session.getState(), session.card, session.canSwitch);
const kindOf = (session: FocusSession) => primaryKind(session.getState(), session.card);
/** Open tasks that are not on a card today, counted as the model counts them. */
function putAwayIn(session: FocusSession): number {
  const { tasks, run } = session.getState();
  return tasks.filter((task) => task.done === null && !run.some((card) => card.task.id === task.id)).length;
}

const SHEET_DESIGNS: readonly LayoutId[] = ['lantern', 'cove', 'folio', 'brace'];
const IN_PLACE_DESIGNS: readonly LayoutId[] = ['instrument', 'sill'];

describe('the small keys', () => {
  it('are all left out of an empty planner, where the large key is already Capture', async () => {
    const session = await openSession();
    assert.equal(kindOf(session), 'capture');
    assert.deepEqual(keysOf(session), []);
  });

  it('leave out “Another” when there is no other card to show', async () => {
    const session = await openSession({ tasks: [URGENT] });
    assert.deepEqual(keysOf(session), ['stuck', 'capture']);
  });

  it('are all three there when a card is waiting and another can take its place', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK] });
    assert.deepEqual(keysOf(session), ['stuck', 'another', 'capture']);
  });

  it('stay while the timer runs', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    assert.deepEqual(keysOf(session), ['stuck', 'another', 'capture']);
  });

  it('are only Capture on the win screen, where the card is already dealt with', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    await session.didIt();
    assert.deepEqual(keysOf(session), ['capture']);
  });

  it('are only Capture when the run is done and the large key offers one more', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.alreadyDone();
    await session.alreadyDone();
    assert.equal(kindOf(session), 'oneMore');
    assert.deepEqual(keysOf(session), ['capture']);
  });

  it('are only Capture when every card was put off and the large key offers one more', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK, LATER] });
    await session.notToday();
    await session.notToday();
    assert.deepEqual(session.getState().run, []);
    assert.equal(kindOf(session), 'oneMore');
    assert.deepEqual(keysOf(session), ['capture']);

    session.oneMore();
    assert.deepEqual(session.getState().run.map((card) => card.task.id), ['later']);
  });

  it('do not gain a second Capture while the first-run capture is open in place', async () => {
    const session = await openSession({ layout: 'instrument' });
    session.openSheet('capture');
    assert.equal(kindOf(session), 'catch');
    assert.deepEqual(keysOf(session), []);
  });
});

describe('the large key while a thought is being typed', () => {
  for (const layout of IN_PLACE_DESIGNS) {
    it(`saves the thought in ${layout}, where capture is drawn in place and the key is in reach`, async () => {
      const session = await openSession({ tasks: [URGENT], layout });
      session.openSheet('capture');
      assert.equal(kindOf(session), 'catch');
    });
  }

  for (const layout of SHEET_DESIGNS) {
    it(`keeps its ordinary words in ${layout}, where it lies under the sheet and could only close it`, async () => {
      const session = await openSession({ tasks: [URGENT], layout });
      session.openSheet('capture');
      assert.equal(kindOf(session), 'start');

      const empty = await openSession({ layout });
      empty.openSheet('capture');
      assert.equal(kindOf(empty), 'capture');
    });
  }

  it('is the way back from any other sheet', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.openSheet('stuck');
    assert.equal(kindOf(session), 'back');
  });
});

describe('what is said when there is no card', () => {
  const messageOf = (session: FocusSession) => emptyMessage({ state: session.getState(), putAway: putAwayIn(session) });

  it('invites the first thought into a planner that is really empty', async () => {
    const session = await openSession();
    assert.deepEqual(messageOf(session), { title: 'Nothing is waiting', line: 'Catch a thought and it becomes your first card.' });
  });

  it('says that everything is put away after every card was put off, without counting them', async () => {
    const session = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    await session.notToday();
    assert.equal(session.card, null);

    const message = messageOf(session);
    assert.equal(message.title, 'Nothing is waiting today');
    assert.doesNotMatch(message.line, /first card/);
    assert.doesNotMatch(`${message.title} ${message.line}`, /\d/);
  });

  it('says the run is done when its cards were worked through', async () => {
    const session = await openSession({ tasks: [URGENT] });
    await session.alreadyDone();
    assert.equal(messageOf(session).title, 'Today’s run is done');
  });
});
