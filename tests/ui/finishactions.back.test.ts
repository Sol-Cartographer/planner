import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Shelf } from '../../src/core/tidy.ts';
import type { Block, Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  OPENED_TODAY,
  PLANTS,
  QUICK,
  RENT,
  StubbornStore,
  TOMORROW,
  URGENT,
  logged,
  noteOf,
  onWinScreen,
  openSession,
  runIds,
  settle,
  writeInNote,
} from './sessions.ts';

const block = (taskId: string, time: string, day = TODAY, minutes = 30): Block => ({ day, time, minutes, taskId });

/** A store that moves no note before it is told to, as a vault that has many links to follow first. */
class SlowMove extends MemoryStore {
  private letGo = (): void => undefined;
  private readonly ready = new Promise<void>((resolve) => (this.letGo = resolve));

  async goOn(): Promise<void> {
    this.letGo();
    await settle();
  }

  override async moveTask(id: string, shelf: Shelf) {
    await this.ready;
    return super.moveTask(id, shelf);
  }
}

describe('taking a finish back', () => {
  const kinds: [string, Task][] = [
    ['for good', QUICK],
    ['for this time', PLANTS],
    ['for this time, with a date', RENT],
  ];
  for (const [how, task] of kinds) {
    it(`has the note, the card and the plan as they were when it was finished ${how}`, async () => {
      const blocks = [block(task.id, '14:00'), block(task.id, '09:00', TOMORROW)];
      const { session, store } = await openSession({ tasks: [task, URGENT], blocks });
      session.showCard(task.id);
      await session.alreadyDone();
      assert.equal(session.getState().canUndo, true);
      await session.takeBack();
      assert.deepEqual(await noteOf(store, task.id), task);
      assert.deepEqual((await store.loadShelves()).archive, []);
      assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), blocks);
      assert.deepEqual([runIds(session), session.card?.task], [[task.id, 'urgent'], task]);
      assert.deepEqual([session.getState().status, session.getState().canUndo], ['Next up', false]);
      assert.equal(logged(store).at(-1), `took back that “${task.title}” was finished`);
    });
  }

  it('leads to the card and not to its win, with what was said there', async () => {
    const { session } = await onWinScreen({ tasks: [PLANTS] });
    await session.finish(4, 'Less for the fern.');
    await session.takeBack();
    const { felt, pickUp } = session.card!.task;
    assert.deepEqual([session.getState().phase, felt, pickUp], ['card', 4, 'Less for the fern.']);
  });

  it('gives a card that was made smaller its step back', async () => {
    const { session } = await openSession({ tasks: [PLANTS] });
    await session.stuck('tooBig');
    const { step } = session.card!;
    await session.alreadyDone();
    await session.takeBack();
    assert.equal(session.card?.step, step);
  });

  it('keeps what was written in the note since', async () => {
    const { session, store } = await openSession({ tasks: [RENT] });
    await session.alreadyDone();
    await writeInNote(store, 'rent', { title: 'Pay the new rent', due: '2027-01-20' });
    await session.takeBack();
    const { title, due, lastDone, reviewOn } = await noteOf(store, 'rent');
    assert.deepEqual({ title, due, lastDone, reviewOn }, { title: 'Pay the new rent', due: '2027-01-20', lastDone: null, reviewOn: null });
  });

  it('leaves what was paid, and finishing it again pays nothing', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    for (let count = 0; count < 3; count += 1) {
      await session.alreadyDone();
      await session.takeBack();
    }
    assert.equal((await store.loadProgress()).timber, 2);
  });

  it('waits for the note when that is still on its way to the archive', async () => {
    const store = new SlowMove({ tasks: [QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    void session.alreadyDone();
    await settle();
    void session.takeBack();
    await settle();
    await store.goOn();
    assert.deepEqual([(await noteOf(store, 'quick')).done, (await store.loadShelves()).archive], [null, []]);
    assert.equal(session.card?.task.id, 'quick');
  });

  it('puts the card behind the others when the next one was started meanwhile', async () => {
    const store = new SlowMove({ tasks: [QUICK, URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    void session.alreadyDone();
    await settle();
    void session.takeBack();
    session.start();
    await store.goOn();
    assert.deepEqual([session.getState().phase, session.card?.task.id], ['running', 'urgent']);
    assert.equal(runIds(session).at(-1), 'quick');
  });

  it('can be tried again when it could not be saved', async () => {
    const store = new StubbornStore({ tasks: [QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    await session.alreadyDone();
    store.refusing = true;
    await session.takeBack();
    assert.deepEqual([session.card, session.getState().canUndo], [null, true]);
    store.refusing = false;
    await session.takeBack();
    assert.equal(session.card?.task.id, 'quick');
  });

  it('is offered only while the line about it is on screen', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    await session.alreadyDone();
    session.start();
    assert.equal(session.getState().canUndo, false);
    await session.takeBack();
    assert.equal((await noteOf(store, 'quick')).done, TODAY);
  });
});

describe('what was finished today', () => {
  const PILLS = makeTask({ id: 'pills', title: 'Take the pills', comesBack: 'every day', lastDone: `${TODAY}T08:14:00`, reviewOn: TOMORROW });
  const said = (session: FocusSession) => session.doneToday.map(({ time, task }) => `${time} ${task.title}`);

  it('can be looked up, with the time, unless that is switched off', async () => {
    const { session } = await openSession({ tasks: [QUICK, PILLS] });
    await session.alreadyDone();
    assert.deepEqual(said(session), ['08:14 Take the pills', '12:00 Quick']);
    const { look } = session.getState();
    session.setLook({ ...look, parts: { ...look.parts, done: false } });
    assert.deepEqual(said(session), []);
  });

  it('can be opened again: its note goes back, and its card is up in place of the one that was finished', async () => {
    const { session, store } = await openSession({ tasks: [QUICK, URGENT] });
    await session.alreadyDone();
    session.openSheet('done');
    await session.openAgain('quick');
    assert.deepEqual(await noteOf(store, 'quick'), QUICK);
    assert.deepEqual((await store.loadShelves()).archive, []);
    assert.deepEqual([session.card?.task.id, runIds(session)], ['quick', ['quick', 'urgent']]);
    assert.deepEqual([session.getState().sheet, session.getState().status, said(session)], [null, 'Next up', []]);
    assert.equal(logged(store).at(-1), 'took back that “Quick” was finished');
  });

  /** Half its list is ticked, it was left off in the hall, it was done a week ago, and there is time set aside for it. */
  const ROUND = { ...PLANTS, lastDone: '2026-12-08T10:00:00' };

  it('has all of it back that Undo would give back: its ticks, its line, when it was done before and its time', async () => {
    const blocks = [block('plants', '14:00')];
    const { session, store } = await openSession({ tasks: [ROUND, URGENT], blocks });
    session.showCard('plants');
    await session.alreadyDone();
    session.moveOn();
    await session.openAgain('plants');
    assert.deepEqual(await noteOf(store, 'plants'), ROUND);
    assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), blocks);
  });

  it('is as after the first time when it was finished twice, and as before both when that is opened again, too', async () => {
    const { session, store, clock } = await openSession({ tasks: [ROUND] });
    await session.alreadyDone();
    const once = await noteOf(store, 'plants');
    clock.advance(60);
    await session.bringToday(once);
    await session.alreadyDone();
    await session.openAgain('plants');
    assert.deepEqual(await noteOf(store, 'plants'), { ...once, reviewOn: null });
    await session.openAgain('plants');
    assert.deepEqual(await noteOf(store, 'plants'), ROUND);
  });

  it('goes by the note alone when it was finished on another device since', async () => {
    const { session, store } = await openSession({ tasks: [ROUND] });
    await session.alreadyDone();
    await session.takeBack();
    await writeInNote(store, 'plants', { lastDone: `${TODAY}T15:00:00`, reviewOn: '2026-12-22', pickUp: '' });
    await session.noteChanged('plants');
    await session.openAgain('plants');
    const { lastDone, reviewOn, pickUp } = await noteOf(store, 'plants');
    assert.deepEqual([lastDone, reviewOn, pickUp], [null, null, '']);
  });

  it('goes by the note alone once a new day has begun', async () => {
    const { session, store, clock } = await openSession({ tasks: [ROUND] });
    clock.advance(12.5 * 60 * 60);
    await session.alreadyDone();
    await session.beat();
    await session.openAgain('plants');
    const { lastDone, miniTasks } = await noteOf(store, 'plants');
    assert.deepEqual([lastDone, miniTasks.map(({ done }) => done)], [null, [false, false, false]]);
  });

  it('is opened again only once when that is pressed twice', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    await session.alreadyDone();
    await Promise.all([session.openAgain('quick'), session.openAgain('quick')]);
    assert.equal(logged(store).filter((line) => line.startsWith('took back')).length, 1);
  });

  it('can be opened again while its note is still on its way to the archive, and stays out of it', async () => {
    const store = new SlowMove({ tasks: [QUICK, URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    void session.alreadyDone();
    await settle();
    const opening = session.openAgain('quick');
    await store.goOn();
    await opening;
    assert.deepEqual([(await noteOf(store, 'quick')).done, (await store.loadShelves()).archive], [null, []]);
    assert.equal(session.card?.task.id, 'quick');
  });

  it('is simply here today when it comes back, and its next finish passes no date over', async () => {
    const { session, store } = await openSession({ tasks: [RENT] });
    await session.alreadyDone();
    await session.openAgain('rent');
    const { due, reviewOn, lastDone } = await noteOf(store, 'rent');
    assert.deepEqual({ due, reviewOn, lastDone }, { due: TODAY, reviewOn: null, lastDone: null });
    await session.alreadyDone();
    assert.equal((await noteOf(store, 'rent')).due, '2027-01-15');
    assert.equal(session.getState().progress.timber, 2);
  });

  it('comes after the card that is being worked, and stops no timer', async () => {
    const { session } = await openSession({ tasks: [QUICK, URGENT] });
    await session.alreadyDone();
    session.start();
    await session.openAgain('quick');
    assert.deepEqual([session.getState().phase, session.card?.task.id], ['running', 'urgent']);
    assert.deepEqual(runIds(session), ['urgent', 'quick']);
  });

  it('can be opened again when it was done before Focus was opened', async () => {
    const { session } = await openSession({ tasks: [PILLS, { ...QUICK, done: TODAY }], archived: ['quick'] });
    await session.openAgain('pills');
    await session.openAgain('quick');
    assert.deepEqual([session.card?.task.id, runIds(session)], ['quick', ['quick', 'pills']]);
  });
});
