import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { LIST_DONE_STEP } from '../../src/core/minitasks.ts';
import type { Block, Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { awayFromRun } from '../../src/ui/returning.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import {
  OPENED_TODAY,
  PLANTS,
  QUICK,
  RENT,
  TOMORROW,
  URGENT,
  logged,
  noteOf,
  onWinScreen,
  openSession,
  runIds,
  writeInNote,
} from './sessions.ts';

const NOW = `${TODAY}T12:00:00`;

const block = (taskId: string, time: string, day = TODAY, minutes = 30): Block => ({ day, time, minutes, taskId });

/** A store that does something else first when it is asked to change the island, or fails to. */
class BusyIsland extends MemoryStore {
  meanwhile = async (): Promise<void> => undefined;
  override async changeProgress(...change: Parameters<MemoryStore['changeProgress']>) {
    await this.meanwhile();
    return super.changeProgress(...change);
  }
}

describe('finishing', () => {
  it('marks the task done with what the win screen asked, pays and moves on', async () => {
    const { session, store } = await onWinScreen({ tasks: [URGENT, QUICK] });
    await session.finish(4, 'Sent it.');
    const { done, lastDone, felt, pickUp } = await noteOf(store, 'quick');
    assert.deepEqual({ done, lastDone, felt, pickUp }, { done: TODAY, lastDone: NOW, felt: 4, pickUp: 'Sent it.' });
    assert.equal(session.getState().progress.timber, 3);
    assert.equal(session.card?.task.id, 'urgent');
    assert.ok(logged(store).includes('finished “Quick”'));
  });

  it('“Already done” needs no timer and earns the same', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.alreadyDone();
    assert.equal((await noteOf(store, 'quick')).done, TODAY);
    assert.equal(session.getState().progress.timber, 2);
    assert.equal(session.card?.task.id, 'urgent');
    assert.ok(logged(store).includes('finished “Quick” (already done)'));
  });

  it('pays stone for a task the note calls dreaded, whatever the card thought', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await writeInNote(store, 'urgent', { flaggedDread: true });
    await session.alreadyDone();
    assert.equal(session.getState().progress.stone, 1);
  });

  it('keeps the day and pays nothing when the task was finished on another device meanwhile', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    const { id } = session.card!.task;
    await store.changeTask(id, (task) => ({ ...task, done: '2026-12-14' }));
    await session.alreadyDone();
    assert.equal((await noteOf(store, id)).done, '2026-12-14');
    assert.equal(session.getState().progress.timber, 0);
  });

  it('pays once and passes over no card when it is pressed twice', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await Promise.all([session.alreadyDone(), session.alreadyDone()]);
    assert.equal((await store.loadProgress()).timber, 2);
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('passes over no card when the finished one leaves the run while it is being saved', async () => {
    const store = new BusyIsland({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.meanwhile = () => session.letGo('quick');
    await session.alreadyDone();
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('frees the time still set aside for the task, on every day, and keeps a block that has begun', async () => {
    const begun = block('quick', '11:45');
    const others = [block('urgent', '15:00'), block('nobody', '16:00', TOMORROW)];
    const blocks = [begun, block('quick', '14:00'), block('quick', '09:00', TOMORROW), ...others];
    const { session, store } = await openSession({ tasks: [URGENT, QUICK], blocks });
    await session.alreadyDone();
    assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), [begun, ...others]);
  });
});

describe('finishing a task that comes back', () => {
  it('puts it away until then, as new, with its note among the open ones, and pays the same', async () => {
    const { session, store } = await onWinScreen({ tasks: [PLANTS] });
    await session.finish(4, '');
    const { done, lastDone, reviewOn, miniTasks, pickUp, felt } = await noteOf(store, 'plants');
    assert.deepEqual({ done, lastDone, reviewOn, pickUp, felt }, { done: null, lastDone: NOW, reviewOn: '2026-12-22', pickUp: '', felt: 4 });
    assert.deepEqual(miniTasks.map((mini) => mini.done), [false, false, false]);
    assert.deepEqual((await store.loadShelves()).archive, []);
    assert.equal(session.getState().progress.timber, 3);
    assert.equal(session.card, null);
  });

  it('leaves today’s run, also when another card was brought up in the same moment', async () => {
    const { session } = await openSession({ tasks: [PLANTS, URGENT] });
    session.showCard('plants');
    const finishing = session.alreadyDone();
    session.showCard('urgent');
    await finishing;
    assert.deepEqual(runIds(session), ['urgent']);
  });

  it('is not offered again that day', async () => {
    const { session } = await openSession({ tasks: [{ ...PLANTS, comesBack: 'every day' }] });
    await session.alreadyDone();
    session.oneMore();
    assert.equal(session.card, null);
  });

  const lines: [string | null, string][] = [
    [null, 'Finished. That one is done.'],
    ['every day', 'Finished. Back tomorrow.'],
    ['every 3 days', 'Finished. Back on Friday.'],
    ['every week', 'Finished. Back on 22 Dec.'],
  ];
  for (const [comesBack, line] of lines) {
    it(`says “${line}” when it comes back ${comesBack ?? 'never'}`, async () => {
      const { session } = await openSession({ tasks: [{ ...QUICK, comesBack }] });
      await session.alreadyDone();
      assert.equal(session.getState().status, line);
    });
  }

  it('says no more than that it is finished when the day it is back on has begun already', async () => {
    const { session, clock } = await onWinScreen({ tasks: [{ ...PLANTS, comesBack: 'every day' }] });
    clock.advance(12.5 * 60 * 60);
    await session.finish(null, '');
    assert.equal(session.getState().status, 'Finished. That one is done.');
  });

  it('keeps what was typed for next time on the win screen', async () => {
    const { session, store } = await onWinScreen({ tasks: [PLANTS] });
    await session.noteAnswers(null, 'Less for the fern.');
    await session.finish(null, 'Less for the fern.');
    assert.equal((await noteOf(store, 'plants')).pickUp, 'Less for the fern.');
  });

  it('shows the card as it was until it goes', async () => {
    const { session } = await openSession({ tasks: [{ ...PLANTS, miniTasks: [{ text: 'Fill the can', done: true }] }] });
    const steps = new Set<string>();
    session.subscribe(() => steps.add(session.card?.step ?? 'gone'));
    await session.alreadyDone();
    assert.deepEqual([...steps], [LIST_DONE_STEP, 'gone']);
  });

  it('frees the time set aside before it is back, and leaves what is planned for later', async () => {
    const later = block('plants', '09:00', '2026-12-22');
    const { session, store } = await openSession({ tasks: [PLANTS], blocks: [block('plants', '14:00'), block('plants', '09:00', TOMORROW), later] });
    await session.alreadyDone();
    assert.deepEqual(await store.loadBlocks(TODAY, '2026-12-28'), [later]);
  });

  it('counts for the day that is not over for somebody at work past midnight, and says when it really was', async () => {
    const { session, store, clock } = await onWinScreen({ tasks: [PLANTS] });
    clock.advance(12.5 * 60 * 60);
    await session.finish(null, '');
    const { lastDone, reviewOn } = await noteOf(store, 'plants');
    assert.deepEqual([lastDone, reviewOn], [`${TOMORROW}T00:30:00`, '2026-12-22']);
  });

  describe('when it was finished on another device meanwhile', () => {
    const there: Partial<Task> = { lastDone: '2026-12-14T22:00:00', due: '2027-01-15', reviewOn: '2027-01-14' };
    const waysToKnow: [string, (session: FocusSession) => Promise<void>][] = [
      ['and nobody has told Focus yet', async () => undefined],
      ['and Focus was told while its win was on screen', (session) => session.noteChanged('rent')],
    ];
    for (const [when, tell] of waysToKnow) {
      it(`changes nothing and pays nothing, ${when}`, async () => {
        const { session, store } = await onWinScreen({ tasks: [RENT] });
        const inNote = await writeInNote(store, 'rent', there);
        await tell(session);
        await session.finish(null, '');
        assert.deepEqual(await noteOf(store, 'rent'), inNote);
        const { progress, status, canUndo } = session.getState();
        assert.deepEqual([progress.timber, status, canUndo], [1, 'Finished. Back on 14 Jan.', false]);
      });
    }
  });

  it('moves its date on once, also when the island could not be written at the first press', async () => {
    const store = new BusyIsland({ tasks: [RENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.meanwhile = () => Promise.reject(new Error('The file is locked.'));
    await session.alreadyDone();
    assert.equal(session.card?.task.id, 'rent');
    store.meanwhile = async () => undefined;
    await session.alreadyDone();
    assert.equal((await noteOf(store, 'rent')).due, '2027-01-15');
    assert.equal(session.card, null);
  });
});

describe('a task that is brought back on the day it was finished', () => {
  async function broughtBack() {
    const opened = await openSession({ tasks: [RENT, URGENT] });
    const { session } = opened;
    session.showCard('rent');
    await session.alreadyDone();
    for (const task of awayFromRun(session.getState())) await session.bringToday(task);
    return opened;
  }

  it('is found among what is put away, and has a new card, as it is now', async () => {
    const { session } = await broughtBack();
    assert.deepEqual(runIds(session), ['rent', 'urgent', 'rent']);
    session.showCard('rent');
    assert.deepEqual([session.card?.task.due, session.getState().phase], ['2027-01-15', 'card']);
  });

  it('is finished once more without another pay, and its date stays', async () => {
    const { session, store } = await broughtBack();
    session.showCard('rent');
    await session.alreadyDone();
    assert.equal((await noteOf(store, 'rent')).due, '2027-01-15');
    assert.equal(session.getState().progress.timber, 2);
  });

  it('takes the place of the line about its finish when no other card is waiting', async () => {
    const { session } = await openSession({ tasks: [RENT] });
    await session.alreadyDone();
    await session.bringToday(RENT);
    assert.deepEqual([session.card?.task.id, session.getState().status], ['rent', 'Next up']);
  });
});
