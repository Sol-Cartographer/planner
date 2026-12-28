import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PretendPhone } from '../../src/app/pretendphone.ts';
import { addDays } from '../../src/core/dates.ts';
import type { Ping } from '../../src/core/pings.ts';
import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import { newNote } from '../../src/store/tasknote.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { TOMORROW, edit, settle } from '../ui/sessions.ts';
import { callsDuring, makeApp, openApp, stillInICloud } from './apps.ts';

const TAX = makeTask({ id: 'Tax return', title: 'Tax return', step: 'Find last year’s return.' });
const ONE_TASK = { 'tasks/Tax return.md': newNote(TAX) };
const PLANNER = {
  ...ONE_TASK,
  'plan.md': `- ${TODAY} 14:00-14:45 [[Tax return]]\n`,
  'appointments.md': `- ${TODAY} 15:00 Dentist\n`,
};

const WITHOUT_DAY = { ...DEFAULT_SETTINGS.look, parts: { ...DEFAULT_SETTINGS.look.parts, day: false } };

const times = (list: ReadonlyArray<{ day: string; time: string }>) => list.map(({ day, time }) => (day === TODAY ? time : `${day} ${time}`));

const handedOver = (phone: PretendPhone) => phone.asked.filter((name) => /^(pings\.set|widget\.|timer\.)/.test(name));

const timerRingsAt = (phone: PretendPhone) => phone.timer?.ring?.time;

describe('what lies ahead', () => {
  it('is with the phone once the notes are read: the pings, the widget, and that no timer runs', async () => {
    const { phone } = await openApp({ notes: PLANNER });
    assert.deepEqual(times(phone.pings), ['14:00', '14:50', '15:00', '17:30']);
    assert.deepEqual(times(phone.widget.slice(0, 5)), ['12:00', '14:00', '14:45', '15:00', '15:30']);
    assert.equal(phone.timer, null);
  });

  for (const note of ['plan.md', 'timer.md']) {
    it(`stays as it was on the phone until then, and while ${note} cannot be read`, async () => {
      const { phone, news } = await makeApp({ notes: PLANNER, prepare: stillInICloud(note) });
      await settle();
      assert.deepEqual(handedOver(phone), []);
      await news.begin();
      assert.deepEqual(handedOver(phone), []);

      phone.files.before = () => {};
      phone.tell({ name: 'front' });
      await settle();
      assert.equal(phone.pings.length, 4);
    });
  }

  it('is handed over again on another day, with the hard stop of that day', async () => {
    const { phone, pass } = await openApp({ notes: ONE_TASK });
    pass(24 * 60);
    phone.tell({ name: 'front' });
    await settle();
    assert.deepEqual(times(phone.pings), [`${TOMORROW} 17:30`]);
  });

  it('follows the hard stop', async () => {
    const { app, phone } = await openApp({ notes: ONE_TASK });
    app.setTime('hardStop', '16:00');
    await settle();
    assert.deepEqual(times(phone.pings), ['16:00']);
  });

  it('rings no hard stop for someone new, who has not heard of one', async () => {
    const { app, phone } = await openApp();
    assert.deepEqual(phone.pings, []);
    await app.session.capture('Call the bank');
    await settle();
    assert.deepEqual(times(phone.pings), ['17:30']);
  });

  it('leaves out what is planned while the day is switched off', async () => {
    const { phone } = await openApp({ notes: PLANNER, settings: { look: WITHOUT_DAY } });
    assert.deepEqual(times(phone.pings), ['14:50', '15:00', '17:30']);
    assert.ok(phone.widget.every(({ label }) => label === ''));
  });

  it('has no pings before the phone may ring, and all of them right after', async () => {
    const { app, phone } = await openApp({ notes: PLANNER, prepare: (one) => (one.pingsAllowed = 'notAsked') });
    assert.deepEqual(phone.pings, []);
    await app.allowPings();
    await settle();
    assert.equal(phone.pings.length, 4);
  });
});

describe('the word a day', () => {
  const openWithWord = () => openApp({ notes: ONE_TASK, settings: { dailyWord: true } });
  const daysOfPingsAt = (time: string, phone: PretendPhone) => phone.pings.filter((ping) => ping.time === time).map(({ day }) => day);
  const inDays = (...counts: number[]) => counts.map((count) => addDays(TODAY, count));

  it('begins again tomorrow whenever the person looks in', async () => {
    const { phone, pass } = await openWithWord();
    assert.deepEqual(daysOfPingsAt('10:00', phone), inDays(1, 2, 3));
    phone.leave();
    pass(24 * 60);
    phone.comeBack();
    await settle();
    assert.deepEqual(daysOfPingsAt('10:00', phone), inDays(2, 3, 4));
  });

  it('stops by itself when nobody does', async () => {
    const { phone, pass } = await openWithWord();
    phone.leave();
    pass(10 * 24 * 60);
    const said = phone.rung.map(({ title }) => title);
    assert.deepEqual(said, ['Hard stop', 'One small step', 'One small step', 'Everything is where you left it']);
  });

  /** Later is pressed on the word of the next morning, and Focus is opened right after that. */
  async function openAfterLater() {
    const opened = await openWithWord();
    const { phone, pass, now } = opened;
    phone.leave();
    pass(22 * 60);
    phone.press(phone.rung.at(-1) as Ping, 'later', now());
    phone.comeBack();
    await settle();
    return opened;
  }

  it('comes again an hour after Later, once, also when the person looks in before', async () => {
    const { phone } = await openAfterLater();
    assert.deepEqual(daysOfPingsAt('11:00', phone), [TOMORROW]);
  });

  it('comes again also when iOS has ended the app meanwhile', async () => {
    const { phone } = await openAfterLater();
    const later = await makeApp({ notes: ONE_TASK, prepare: (same) => (same.settings = phone.settings) });
    later.pass(22 * 60);
    await later.news.begin();
    await settle();
    assert.deepEqual(daysOfPingsAt('11:00', later.phone), [TOMORROW]);
  });

  for (const [what, act] of [
    ['begun', (session) => session.start()],
    ['done', (session) => session.alreadyDone()],
    ['put off', (session) => session.notToday()],
  ] as [string, (session: FocusSession) => unknown][]) {
    it(`does not come again once its task is ${what}`, async () => {
      const { app, phone } = await openAfterLater();
      await act(app.session);
      await settle();
      assert.deepEqual(daysOfPingsAt('11:00', phone), []);
    });
  }

  it('comes at the time that is set', async () => {
    const { app, phone } = await openWithWord();
    app.setTime('dailyWordAt', '08:30');
    await settle();
    assert.deepEqual(daysOfPingsAt('08:30', phone), inDays(1, 2, 3));
  });

  it('comes no more once it is switched off, nor does the one that Later was pressed on', async () => {
    const { app, phone } = await openAfterLater();
    app.changeSettings({ dailyWord: false });
    await settle();
    assert.deepEqual(times(phone.pings), [`${TOMORROW} 17:30`]);
  });
});

describe('a timer', () => {
  it('is on the Lock Screen, and set to ring, before anything else can happen', async () => {
    const { app, phone } = await openApp({ notes: PLANNER });
    app.session.start();
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
    assert.deepEqual([phone.timer?.title, phone.timer?.step, timerRingsAt(phone)], ['Tax return', 'Find last year’s return.', '12:05:00']);
  });

  it('is set to ring once the phone may, also when that is settled while it runs', async () => {
    const { app, phone } = await openApp({ notes: PLANNER, prepare: (one) => (one.pingsAllowed = 'notAsked') });
    app.session.start();
    await settle();
    assert.equal(timerRingsAt(phone), undefined);
    await app.allowPings();
    await settle();
    assert.equal(timerRingsAt(phone), '12:05:00');
  });

  it('is shown and rings also when another note cannot be read, and goes when it is done', async () => {
    const { app, phone } = await openApp({ notes: PLANNER, prepare: stillInICloud('plan.md') });
    app.session.start();
    await settle();
    assert.equal(timerRingsAt(phone), '12:05:00');
    await app.session.stuck('tooBig');
    await settle();
    assert.equal(phone.timer, null);
    assert.deepEqual(handedOver(phone), ['timer.show', 'timer.hide']);
  });

  it('is told of once, however long it runs', async () => {
    const { app, phone, pass } = await openApp({ notes: PLANNER });
    app.session.start();
    await settle();
    const calls = await callsDuring(phone, () => {
      for (const minutes of [1, 2, 1]) {
        pass(minutes);
        app.session.tick();
      }
    });
    assert.equal(app.session.getState().timer?.left, 60);
    assert.deepEqual(calls, []);
  });

  it('that was left running is shown when the app opens, and never taken off and put back', async () => {
    const { phone, app } = await openApp({ notes: PLANNER });
    app.session.start();
    await settle();
    const later = await openApp({ notes: Object.fromEntries(phone.files.texts) });
    assert.deepEqual(later.phone.asked.filter((name) => name.startsWith('timer.')), ['timer.show']);
  });

  it('that runs out rings, and goes from the Lock Screen', async () => {
    const { app, phone, pass } = await openApp({ notes: ONE_TASK });
    app.session.start();
    await settle();
    pass(5);
    app.session.tick();
    await settle();
    assert.deepEqual([phone.rung.map(({ title }) => title), phone.timer], [['Time is up'], null]);
  });

  it('that was given up does not ring', async () => {
    const { app, phone, pass } = await openApp({ notes: ONE_TASK });
    app.session.start();
    await app.session.stuck('tooBig');
    await settle();
    pass(5);
    assert.deepEqual(phone.rung, []);
  });

  it('goes from the Lock Screen when it is done, and leaves the pings alone', async () => {
    const { app, phone, pass } = await openApp({ notes: PLANNER });
    const pings = [...phone.pings];
    app.session.start();
    pass(1);
    await app.session.didIt();
    await settle();
    assert.deepEqual([phone.timer, phone.pings], [null, pings]);
  });
});

describe('the same thing', () => {
  it('is not handed over twice, also when a task has changed and time has gone by', async () => {
    const { app, phone, pass } = await openApp({ notes: PLANNER });
    pass(125);
    const calls = await callsDuring(phone, () => edit(app.session, TAX, { urgency: 3 }));
    assert.equal(app.session.getState().tasks[0]?.urgency, 3);
    assert.deepEqual(calls, []);
  });

  it('is handed over at the next change when it did not arrive, and only that', async () => {
    const { app, phone } = await openApp({ notes: PLANNER });
    phone.before = (name) => {
      if (name === 'pings.set') throw new Error('The phone is busy.');
    };
    app.setTime('hardStop', '16:00');
    await settle();
    phone.before = () => {};
    const calls = await callsDuring(phone, () => edit(app.session, TAX, { urgency: 3 }));
    assert.deepEqual(calls, ['pings.set']);
    assert.equal(times(phone.pings).at(-1), '16:00');
  });
});

it('waits for one to arrive before it hands over the next, so that the newest is what stays', async () => {
  const { app, phone } = await openApp({ notes: ONE_TASK });
  const ask = phone.ask.bind(phone);
  let isSlow = true;
  phone.ask = async (name, ...input) => {
    if (name === 'pings.set' && isSlow) {
      isSlow = false;
      await settle();
    }
    return ask(name, ...input);
  };
  app.setTime('hardStop', '16:00');
  await Promise.resolve();
  app.setTime('hardStop', '15:00');
  await settle();
  await settle();
  assert.deepEqual(times(phone.pings), ['15:00']);
});
