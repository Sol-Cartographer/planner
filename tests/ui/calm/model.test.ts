import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import { NO_TIDY_CONSENT } from '../../../src/core/tidy.ts';
import { newSavedTimer } from '../../../src/core/timer.ts';
import type { SavedTimer } from '../../../src/core/timer.ts';
import type { Progress, Task } from '../../../src/core/types.ts';
import { DEFAULT_SETTINGS } from '../../../src/settings.ts';
import type { LayoutId } from '../../../src/settings.ts';
import { MemoryStore } from '../../../src/store/memory.ts';
import {
  ASKED,
  BEGAN_WITH,
  KEEP_GOING,
  RUNNING_STATUS,
  clockForm,
  emptyMessage,
  offersKeepGoing,
  offersNotYet,
  primaryKind,
  secondsAvailable,
  smallKeys,
  statusLine,
  stepLabel,
} from '../../../src/ui/calm/model.ts';
import { clockText } from '../../../src/ui/format.ts';
import { FocusSession } from '../../../src/ui/session.ts';
import { TODAY, makeTask } from '../../helpers.ts';

const OPENED_TODAY: Progress = { timber: 0, stone: 0, lastOpened: TODAY, energy: 'normal', energyDay: TODAY, comebackPaid: true };

const URGENT = makeTask({ id: 'urgent', title: 'Urgent', due: TODAY });
const QUICK = makeTask({ id: 'quick', title: 'Quick', minutes: 5 });
const LATER = makeTask({ id: 'later', title: 'Later', minutes: 60 });

const sessions: FocusSession[] = [];

/** An opened session over the given tasks, at noon on `TODAY`, drawn in the given design. */
async function openSession(options: { tasks?: Task[]; tray?: string[]; layout?: LayoutId; timer?: SavedTimer } = {}): Promise<FocusSession> {
  const store = new MemoryStore({
    tasks: options.tasks ?? [],
    tray: options.tray ?? [],
    progress: OPENED_TODAY,
    ...(options.timer && { timer: options.timer }),
  });
  const session = new FocusSession(
    store,
    {
      now: () => new Date(`${TODAY}T12:00:00`),
      notify: () => undefined,
      openTask: () => undefined,
      openNote: () => undefined,
      saveLook: () => undefined,
      assistant: () => null,
      timerStarted: () => undefined,
      version: () => '0.4.0',
      tidyConsent: () => NO_TIDY_CONSENT,
      saveTidyConsent: () => undefined,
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

  it('names its length, so the key never promises an open-ended stretch', () => {
    assert.deepEqual(KEEP_GOING, { label: 'Keep going', hint: '25 more minutes on this' });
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

  it('goes while another sheet has made the large key the way back', async () => {
    const session = await openAsked('lantern');
    session.openSheet('look');
    assert.equal(kindOf(session), 'back');
    assert.equal(offered(session), false);
  });

  it('is gone once either answer is given', async () => {
    const yes = await openAsked('instrument');
    await yes.gotToIt();
    assert.equal(offered(yes), false);

    const no = await openAsked('instrument');
    await no.notYet();
    assert.equal(offered(no), false);
  });
});

describe('what the card says while a timer runs', () => {
  it('calls a Start “Just this step”, over the design’s own label for the step', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(statusLine(session.getState()), 'Just this step');
    assert.equal(stepLabel(session.getState()), null);
  });

  it('does not call a Keep going run a step, and says the step is where the card began', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    assert.equal(session.getState().timer?.kind, 'keep-going');
    assert.equal(statusLine(session.getState()), RUNNING_STATUS['keep-going']);
    assert.doesNotMatch(statusLine(session.getState()), /step/i);
    assert.equal(stepLabel(session.getState()), BEGAN_WITH);
  });

  it('leaves the session’s own line and the design’s own label alone when nothing runs', async () => {
    const session = await openSession({ tasks: [URGENT] });
    assert.equal(statusLine(session.getState()), session.getState().status);
    assert.equal(stepLabel(session.getState()), null);

    session.start();
    await session.didIt();
    assert.equal(statusLine(session.getState()), session.getState().status);
    assert.equal(stepLabel(session.getState()), null);
  });
});

describe('the clock switches', () => {
  const timer = { total: 1500, left: 1499, kind: 'keep-going' } as const;

  it('read as digits with seconds and as a phrase without, matching the text that is shown', () => {
    assert.equal(clockForm({ seconds: true }), 'digits');
    assert.equal(clockText(timer, { minutes: true, seconds: true }), '24:59');
    assert.equal(clockForm({ seconds: false }), 'phrase');
    assert.equal(clockText(timer, { minutes: true, seconds: false }), '25 min left');
  });

  it('make Seconds available exactly when switching it would change what is shown', () => {
    for (const minutes of [true, false]) {
      const changes = clockText(timer, { minutes, seconds: true }) !== clockText(timer, { minutes, seconds: false });
      assert.equal(secondsAvailable({ minutes }), changes);
    }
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
