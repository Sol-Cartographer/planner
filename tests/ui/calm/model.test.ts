import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  BEGAN_WITH,
  NOW_ONLY_THIS,
  RUNNING_STATUS,
  anchorLine,
  clockForm,
  emptyMessage,
  isOnlyALook,
  secondsAvailable,
  statusLine,
  stepLabel,
} from '../../../src/ui/calm/model.ts';
import { clockText } from '../../../src/ui/format.ts';
import type { FocusSession } from '../../../src/ui/session.ts';
import { TODAY, makeTask } from '../../helpers.ts';
import { PACKING, QUICK, TOMORROW, URGENT, openSession as open, settle } from '../sessions.ts';
import type { SessionOptions } from '../sessions.ts';

/** The session alone, which is all these tests need. */
const openSession = async (options: SessionOptions = {}) => (await open(options)).session;

const labelOf = (session: FocusSession) => stepLabel(session.getState(), session.card);
/** Whether an open task is on no card today, as the model has it. */
function hasPutAway(session: FocusSession): boolean {
  const { tasks, run } = session.getState();
  return tasks.some((task) => task.done === null && !run.some((card) => card.task.id === task.id));
}

describe('what the card says while a timer runs', () => {
  it('calls a Start “Just this step”, over the design’s own label for the step', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    assert.equal(statusLine(session.getState()), 'Just this step');
    assert.equal(labelOf(session), null);
  });

  it('does not call a Keep going run a step, and says the step is where the card began', async () => {
    const session = await openSession({ tasks: [URGENT] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    assert.equal(session.getState().timer?.kind, 'keep-going');
    assert.equal(statusLine(session.getState()), RUNNING_STATUS['keep-going']);
    assert.doesNotMatch(statusLine(session.getState()), /step/i);
    assert.equal(labelOf(session), BEGAN_WITH);
  });

  it('leaves the session’s own line and the design’s own label alone when nothing runs', async () => {
    const session = await openSession({ tasks: [URGENT] });
    assert.equal(statusLine(session.getState()), session.getState().status);
    assert.equal(labelOf(session), null);

    session.start();
    await session.didIt();
    assert.equal(statusLine(session.getState()), session.getState().status);
    assert.equal(labelOf(session), null);
  });
});

describe('the label over a step from a list', () => {
  const FRESH = { ...PACKING, miniTasks: PACKING.miniTasks.map((mini) => ({ ...mini, done: false })) };

  it('is the design’s own while nothing is ticked: that one really is the first', async () => {
    const session = await openSession({ tasks: [FRESH] });
    assert.equal(labelOf(session), null);
  });

  it('says “now” from the second on, and when nothing is left to tick', async () => {
    const session = await openSession({ tasks: [FRESH] });
    for (const index of [0, 1, 2]) {
      await session.minis.tick('packing', index, true);
      assert.equal(labelOf(session), NOW_ONLY_THIS);
    }
  });

  it('is never “You began with” while one keeps going, since the step came up since', async () => {
    const session = await openSession({ tasks: [FRESH] });
    session.start();
    await session.didIt();
    await session.keepGoing();
    assert.equal(session.card?.step, 'Fold the shirts');
    assert.equal(labelOf(session), NOW_ONLY_THIS);
  });
});

describe('a card that is only a look', () => {
  it('stays one while its timer runs, although the task counts as started by then', async () => {
    const session = await openSession({ tasks: [makeTask({ flaggedDread: true })] });
    assert.equal(isOnlyALook(session.card!), true);
    session.start();
    assert.equal(session.card?.task.starts, 1);
    assert.equal(isOnlyALook(session.card!), true);
  });

  it('is not what a dreaded task gets once it has been faced', async () => {
    const session = await openSession({ tasks: [makeTask({ flaggedDread: true, starts: 1 })] });
    assert.equal(isOnlyALook(session.card!), false);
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

describe('what is said when there is no card', () => {
  const messageOf = (session: FocusSession) => emptyMessage({ state: session.getState(), hasPutAway: hasPutAway(session) });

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

  it('asks for nothing while what was caught is being sorted already', async () => {
    const session = await openSession({ assistant: { id: 'local', complete: () => new Promise(() => undefined) } });
    await session.capture('Call the vet');
    assert.doesNotMatch(messageOf(session).line, /Sort the tray/);
  });

  it('says the run is done when its cards were worked through', async () => {
    const session = await openSession({ tasks: [URGENT] });
    await session.alreadyDone();
    assert.equal(messageOf(session).title, 'Today’s run is done');
  });
});

describe('the day’s edge', () => {
  const appointment = (time: string, title: string, day = TODAY) => ({ day, time, title, minutes: null });
  const lineOf = async (options: SessionOptions) => {
    const session = await openSession(options);
    await settle();
    return anchorLine(session.getState(), '17:30');
  };

  it('is the next of the person’s own appointments, those of a connected calendar and the blocks still ahead', async () => {
    const appointments = [appointment('11:00', 'Team call'), appointment('16:00', 'Dentist'), appointment('12:05', 'Lunch', TOMORROW)];
    const outside = { appointments: [appointment('15:00', 'School run')], allDay: [] };
    const blocks = [{ day: TODAY, time: '14:00', minutes: 30, taskId: 'urgent' }];
    assert.equal(await lineOf({ appointments }), '4 h until Dentist (16:00)');
    assert.equal(await lineOf({ appointments, outside }), '3 h until School run (15:00)');
    assert.equal(await lineOf({ appointments, outside, blocks, tasks: [URGENT] }), '2 h until Urgent (14:00)');
  });

  it('is the hard stop when nothing else is ahead, and passes over a block whose task was put off', async () => {
    const blocks = [{ day: TODAY, time: '14:00', minutes: 30, taskId: 'urgent' }];
    assert.equal(await lineOf({ blocks, tasks: [{ ...URGENT, reviewOn: TOMORROW }] }), '5 h 30 min until your hard stop (17:30)');
  });

  it('is not the hard stop before there is anything here, and is as soon as there is', async () => {
    const outside = { appointments: [appointment('09:00', 'School run')], allDay: [] };
    const stop = '5 h 30 min until your hard stop (17:30)';
    assert.equal(await lineOf({}), null);
    assert.equal(await lineOf({ tasks: [URGENT] }), stop);
    assert.equal(await lineOf({ appointments: [appointment('16:00', 'Dentist', TOMORROW)] }), stop);
    assert.equal(await lineOf({ outside }), stop);
  });

  it('says nothing of a block while the day is switched off', async () => {
    const blocks = [{ day: TODAY, time: '14:00', minutes: 30, taskId: 'urgent' }];
    const session = await openSession({ blocks, tasks: [URGENT] });
    const { look } = session.getState();
    session.setLook({ ...look, parts: { ...look.parts, day: false } });
    assert.equal(anchorLine(session.getState(), '17:30'), '5 h 30 min until your hard stop (17:30)');
  });
});
