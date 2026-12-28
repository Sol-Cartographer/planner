import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { ALL, DENTIST, DENTIST_RINGS, HARD_STOP, HOUR, LETTER, LETTER_BLOCK, LETTER_RINGS, PLANNED, openWithRings, ringing, ringsOf } from './rings.ts';
import { START_SECONDS, TOMORROW, edit, minutesBeforeNoon, settle, writeInNote } from './sessions.ts';

const ONE_STEP = 'One small step: Write the letter: Open the folder';
const LAST_WORD = 'Everything is where you left it';

type Act = (session: FocusSession) => unknown;

/** One thing, and another once the list has followed that. */
const then = (first: Act, second: Act) => async (session: FocusSession) => {
  await first(session);
  await settle();
  await second(session);
};

describe('the list of what has to ring', () => {
  it('is there once the notes are read', async () => {
    const { store } = await openWithRings(PLANNED);
    assert.deepEqual(ringing(store), ALL);
  });

  it('has a timer on it that was found still running', async () => {
    const timer = newSavedTimer('letter', 'start', minutesBeforeNoon(2), START_SECONDS, null);
    const { store } = await openWithRings({ tasks: [LETTER], timer });
    assert.equal(ringing(store)[0], '12:03 Time is up: Write the letter');
  });

  const start: Act = (session) => session.start();
  const cancel: Act = (session) => session.day.removeAppointment(DENTIST);
  const follows: [string, Act, string[]][] = [
    ['a timer that is running', start, ['12:05 Time is up: Write the letter', ...ALL]],
    ['a timer that is given up', then(start, (session) => session.stuck('tooBig')), ALL],
    ['a step that is done before the time is up', then(start, (session) => session.didIt()), ALL],
    ['a task put off by “Not today”', (session) => session.notToday(), [...DENTIST_RINGS, HARD_STOP]],
    ['a task whose “Not today” is undone', then((session) => session.notToday(), (session) => session.takeBack()), ALL],
    ['a task that is finished', (session) => session.alreadyDone(), [...DENTIST_RINGS, HARD_STOP]],
    ['an appointment taken away', cancel, [LETTER_RINGS, HARD_STOP]],
    ['an appointment that is put back', then(cancel, (session) => session.undo()), ALL],
    ['another title', (session) => edit(session, LETTER, { title: 'Write to Ana' }), ['14:00 Write to Ana: Open the folder', ...DENTIST_RINGS, HARD_STOP]],
    [
      'a block moved in its sheet, which is still open',
      (session) => session.day.moveBlock(LETTER_BLOCK, { ...LETTER_BLOCK, time: '16:00' }),
      [...DENTIST_RINGS, '16:00 Write the letter: Open the folder', HARD_STOP],
    ],
  ];
  for (const [what, act, rings] of follows) {
    it(`follows ${what}`, async () => {
      const { session, store } = await openWithRings(PLANNED);
      await act(session);
      await settle();
      assert.deepEqual(ringing(store), rings);
    });
  }

  it('has no hard stop for someone new, who has not heard of one', async () => {
    const { session, store } = await openWithRings();
    assert.deepEqual(ringing(store), []);
    await session.capture('Call the bank');
    await settle();
    assert.deepEqual(ringing(store), [HARD_STOP]);
  });

  it('leaves out what is planned while the day is switched off', async () => {
    const { session, store } = await openWithRings(PLANNED);
    const { look } = session.getState();
    session.tryLook({ ...look, parts: { ...look.parts, day: false } });
    await settle();
    assert.deepEqual(ringing(store), [...DENTIST_RINGS, HARD_STOP]);
  });

  it('follows the settings', async () => {
    const { list, settings, store } = await openWithRings(PLANNED);
    Object.assign(settings, { hardStop: '', rings: { on: true, alarm: false, dailyWordAt: '09:00' } });
    list.keepUp();
    await settle();
    assert.deepEqual(ringing(store).slice(0, 4), [LETTER_RINGS, ...DENTIST_RINGS, `${TOMORROW} 09:00 ${ONE_STEP}`]);
    assert.ok(ringsOf(store).every(({ alarm }) => !alarm));
  });
});

describe('an hour before midnight', () => {
  async function openLate() {
    const opened = await openWithRings({ tasks: [LETTER] });
    await opened.pass(11 * HOUR);
    return opened;
  }

  it('nothing rings any more that day, not even before what begins right after midnight', async () => {
    const { session, store } = await openLate();
    await session.day.addAppointment({ ...DENTIST, day: TOMORROW, time: '00:05' });
    await settle();
    assert.deepEqual(ringing(store), [`${TOMORROW} 00:05 Dentist`]);
  });

  it('a timer that ends on the next day rings there, and so does the one after it', async () => {
    const { clock, pass, session, store } = await openLate();
    clock.advance(57 * 60);
    session.start();
    await settle();
    assert.deepEqual(ringing(store), [`${TOMORROW} 00:02 Time is up: Write the letter`]);

    await pass(5 * 60);
    await session.didIt();
    await session.keepGoing();
    await settle();
    assert.equal(session.getState().today, TODAY);
    assert.deepEqual(ringing(store), [`${TOMORROW} 00:12 Time is up: Write the letter`, `${TOMORROW} ${HARD_STOP}`]);
  });
});

describe('on a new day', () => {
  const openWithWord = () => openWithRings({ tasks: [LETTER], set: { dailyWordAt: '10:00' } });

  it('the hard stop is that of the day, and the word a day begins on the next', async () => {
    const { pass, store } = await openWithWord();
    await pass(24 * HOUR);
    assert.deepEqual(ringing(store), [
      `${TOMORROW} ${HARD_STOP}`,
      `2026-12-17 10:00 ${ONE_STEP}`,
      `2026-12-18 10:00 ${ONE_STEP}`,
      `2026-12-19 10:00 ${LAST_WORD}`,
    ]);
  });

  it('both come to an end when Obsidian stays open and nobody looks in, and what is planned rings all the same', async () => {
    const { pass, phone, session, store } = await openWithWord();
    phone.isSeen = false;
    await pass(24 * HOUR);
    await session.day.addAppointment({ ...DENTIST, day: '2026-12-20' });
    await settle();
    assert.deepEqual(ringing(store), [
      `2026-12-17 10:00 ${ONE_STEP}`,
      `2026-12-18 10:00 ${LAST_WORD}`,
      ...DENTIST_RINGS.map((line) => `2026-12-20 ${line}`),
    ]);
  });

  it('the list waits until the notes were read again, because it knows only yesterday’s', async () => {
    const { clock, list, session, store } = await openWithRings({ tasks: [LETTER], blocks: [{ ...LETTER_BLOCK, day: TOMORROW }] });
    clock.advance(20 * HOUR);
    await writeInNote(store, 'letter', { title: 'Write to Ana' });
    list.comeBack();
    await settle();
    assert.equal(store.ringLists.length, 1);
    await session.beat();
    await settle();
    assert.deepEqual(ringing(store), [`${TOMORROW} 14:00 Write to Ana: Open the folder`, `${TOMORROW} ${HARD_STOP}`]);
  });
});
