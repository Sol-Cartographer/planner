import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../../src/core/timer.ts';
import type { MiniTask, Task } from '../../../src/core/types.ts';
import type { LayoutId } from '../../../src/settings.ts';
import {
  ASKED,
  finishAction,
  keepGoingAction,
  keyMeaning,
  offersKeepGoing,
  offersNotYet,
  primaryAction,
  primaryKind,
  smallKeys,
  takesPress,
} from '../../../src/ui/calm/keys.ts';
import type { FocusSession } from '../../../src/ui/session.ts';
import { TODAY } from '../../helpers.ts';
import { LATER, OPENED_TODAY, PACKING, QUICK, URGENT, onWinScreen, openSession as open } from '../sessions.ts';
import type { SessionOptions } from '../sessions.ts';

/** The session alone, which is all these tests need. */
const openSession = async (options: SessionOptions = {}) => (await open(options)).session;

const keysOf = (session: FocusSession) => smallKeys(session.getState(), session.card, session.canSwitch);
const kindOf = (session: FocusSession) => primaryKind(session.getState(), session.card);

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

describe('a press on the large key', () => {
  const start = keyMeaning(null, 'start', 5000);

  it('does nothing in the first second after the key took on another meaning', () => {
    const didIt = keyMeaning(start, 'didIt', 9000);
    assert.deepEqual([9000, 9999, 10_000].map((now) => takesPress(didIt, now)), [false, false, true]);
  });

  it('counts at once on what the key says first', () => {
    assert.equal(takesPress(start, 5000), true);
  });

  it('counts at once when it saves what was just typed', () => {
    assert.equal(takesPress(keyMeaning(start, 'catch', 9000), 9000), true);
  });

  it('is measured from the change, and not from the last time the key was drawn', () => {
    const didIt = keyMeaning(start, 'didIt', 9000);
    assert.equal(takesPress(keyMeaning(didIt, 'didIt', 9900), 10_000), true);
  });
});

describe('the large key of a win', () => {
  const [charger, shirts] = PACKING.miniTasks as [MiniTask, MiniTask];
  const lists: [string, MiniTask[], string][] = [
    ['“More to do” without a list', [], 'moreToDo'],
    ['“More to do” while something on the list is open', [charger, shirts, { text: 'Weigh the bag', done: false }], 'moreToDo'],
    ['“It is all finished” once the last one is ticked', [charger, shirts], 'allFinished'],
  ];
  for (const [what, miniTasks, kind] of lists) {
    it(`is ${what}`, async () => {
      const session = await openSession({ tasks: [{ ...PACKING, miniTasks }] });
      session.start();
      await session.didIt();
      assert.equal(kindOf(session), kind);
    });
  }

  it('says when a task is back that comes back, and nothing more of any other', async () => {
    const hintFor = async (task: Task) => finishAction(await openSession({ tasks: [task] }), null, '').hint;
    assert.equal(await hintFor({ ...QUICK, comesBack: 'every 3 days' }), 'Comes back on Friday');
    assert.equal(await hintFor(QUICK), '');
  });

  it('does not say “tomorrow” past midnight, when that day has begun already', async () => {
    const { session, clock } = await onWinScreen({ tasks: [{ ...QUICK, comesBack: 'every day' }] });
    assert.equal(finishAction(session, null, '').hint, 'Comes back tomorrow');
    clock.advance(12.5 * 60 * 60);
    assert.equal(finishAction(session, null, '').hint, '');
  });
});

describe('Keep going', () => {
  const offered = (session: FocusSession) => offersKeepGoing(session.getState(), session.card);

  it('is offered on the win screen, beside a large key that still says “More to do”', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    assert.equal(offered(session), true);
    assert.equal(kindOf(session), 'moreToDo');
  });

  it('is not offered on a waiting card, while the timer runs, or with no card', async () => {
    const session = await openSession({ tasks: [URGENT] });
    assert.equal(offered(session), false);
    session.start();
    assert.equal(offered(session), false);

    const empty = await openSession();
    assert.equal(offered(empty), false);
  });

  it('is offered again on the win screen that follows it', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    assert.equal(offered(session), false);
    await session.didIt();
    assert.equal(offered(session), true);
  });

  it('names its length, so the key never promises an open-ended stretch', async () => {
    for (const [keepGoing, hint] of [[12, '12 more minutes on this'], [1, '1 more minute on this']] as const) {
      const { session, plugin } = await open({ tasks: [URGENT], progress: { ...OPENED_TODAY, keepGoing } });
      plugin.startMinutes = 1;
      assert.equal(keepGoingAction(session, null, '').hint, hint);
    }
  });
});

describe('“Did you get to it?”', () => {
  /** A session opened on a timer that ended long before noon, which is therefore asked about. */
  const openAsked = (tasks: Task[] = [URGENT, QUICK]) =>
    openSession({ tasks, timer: newSavedTimer('urgent', 'start', new Date(`${TODAY}T11:00:00`), 300, null) });

  it('makes the large key the yes answer', async () => {
    const session = await openAsked();
    assert.equal(session.getState().phase, 'asked');
    assert.equal(kindOf(session), 'gotToIt');
  });

  it('leaves only Capture among the small keys: the question has its two answers and needs no third', async () => {
    const session = await openAsked();
    assert.equal(session.canSwitch, true);
    assert.deepEqual(keysOf(session), ['capture']);
  });

  it('does not offer Keep going until the answer is yes', async () => {
    const session = await openAsked();
    assert.equal(offersKeepGoing(session.getState(), session.card), false);
    await session.gotToIt();
    assert.equal(offersKeepGoing(session.getState(), session.card), true);
  });

  it('gives back the ordinary keys after “Not yet”', async () => {
    const session = await openAsked();
    await session.notYet();
    assert.equal(kindOf(session), 'start');
    assert.deepEqual(keysOf(session), ['stuck', 'another', 'capture']);
  });

  it('asks in plain words, with answers that explain nothing away', () => {
    assert.equal(ASKED.question, 'Did you get to it?');
    assert.equal(ASKED.yes.label, 'I did');
    assert.equal(ASKED.no.label, 'Not yet');
  });
});

describe('“Not yet” as a key beside the large one', () => {
  const openAsked = (layout: LayoutId) =>
    openSession({ tasks: [URGENT, QUICK], layout, timer: newSavedTimer('urgent', 'start', new Date(`${TODAY}T11:00:00`), 300, null) });
  const offered = (session: FocusSession) => offersNotYet(session.getState(), session.card);

  it('is drawn while the question is asked and the large key is the yes', async () => {
    const session = await openAsked('instrument');
    assert.equal(offered(session), true);
  });

  it('is not drawn on a waiting card, while a timer runs, or on the win screen', async () => {
    const session = await openSession({ tasks: [URGENT] });
    assert.equal(offered(session), false);
    session.start();
    assert.equal(offered(session), false);
    await session.didIt();
    assert.equal(offered(session), false);
  });

  for (const layout of IN_PLACE_DESIGNS) {
    it(`goes while capture has borrowed the large key in ${layout}, and comes back with the yes`, async () => {
      const session = await openAsked(layout);
      session.openSheet('capture');
      assert.equal(kindOf(session), 'catch');
      assert.equal(offered(session), false);
      session.closeSheet();
      assert.equal(offered(session), true);
    });
  }

  it('is gone once either answer is given', async () => {
    const yes = await openAsked('instrument');
    await yes.gotToIt();
    assert.equal(offered(yes), false);

    const no = await openAsked('instrument');
    await no.notYet();
    assert.equal(offered(no), false);
  });
});

it('the words under Start say how long it runs, and follow a change at once', async () => {
  const { session, plugin } = await open({ tasks: [URGENT] });
  const hint = () => primaryAction(session.getState(), session, session.card, null, '').hint;
  assert.equal(hint(), '5 minutes, then you may stop');
  plugin.startMinutes = 15;
  assert.equal(hint(), '15 minutes, then you may stop');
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
});

describe('the large key while another sheet is open', () => {
  for (const layout of IN_PLACE_DESIGNS) {
    it(`is the way back from “I’m stuck” in ${layout}, where that is drawn in place`, async () => {
      const session = await openSession({ tasks: [URGENT], layout });
      session.openSheet('stuck');
      assert.equal(kindOf(session), 'back');
    });
  }

  it('keeps its ordinary words under a sheet that covers it', async () => {
    const session = await openSession({ tasks: [URGENT] });
    for (const sheet of ['edit', 'minis', 'plan'] as const) {
      await session.openAbout(sheet, 'urgent');
      assert.equal(kindOf(session), 'start');
    }
    session.openSheet('look');
    assert.equal(kindOf(session), 'start');
  });
});
