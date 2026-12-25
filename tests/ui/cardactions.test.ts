import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import type { Block } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  OPENED_TODAY,
  PACKING,
  QUICK,
  RenamesMeanwhile,
  STRONG_DAY,
  StubbornStore,
  TOMORROW,
  URGENT,
  logged,
  noteOf,
  openSession,
  runIds,
  settle,
  writeInNote,
} from './sessions.ts';
import type { SessionOptions } from './sessions.ts';

const block = (taskId: string, time: string, day = TODAY, minutes = 30): Block => ({ day, time, minutes, taskId });

/** A session on the win screen of its first card. */
async function onWinScreen(options: SessionOptions) {
  const opened = await openSession(options);
  opened.session.start();
  await opened.session.didIt();
  return opened;
}

describe('finishing', () => {
  it('marks the task done with what the win screen asked, pays and moves on', async () => {
    const { session, store } = await onWinScreen({ tasks: [URGENT, QUICK] });
    await session.finish(4, 'Sent it.');
    const { done, felt, pickUp } = await noteOf(store, 'quick');
    assert.deepEqual({ done, felt, pickUp }, { done: TODAY, felt: 4, pickUp: 'Sent it.' });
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
    class BusyIsland extends MemoryStore {
      meanwhile = async (): Promise<void> => undefined;
      override async changeProgress(...change: Parameters<MemoryStore['changeProgress']>) {
        await this.meanwhile();
        return super.changeProgress(...change);
      }
    }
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

describe('keeping a card for another time', () => {
  it('leaves the task open, saves where to pick it up and moves on', async () => {
    const { session, store } = await onWinScreen({ tasks: [URGENT, QUICK] });
    await session.keep(null, 'Stopped at page two.');
    const { done, pickUp } = await noteOf(store, 'quick');
    assert.deepEqual({ done, pickUp }, { done: null, pickUp: 'Stopped at page two.' });
    assert.equal(session.card?.task.id, 'urgent');
    assert.equal(session.getState().status, 'Kept for later');
  });
});

describe('a win screen the app may not come back to', () => {
  it('has what it holds put into the note, and stays', async () => {
    const { session, store } = await onWinScreen({ tasks: [URGENT, QUICK] });
    await session.noteAnswers(4, 'Stopped at page two.');
    const { done, felt, pickUp } = await noteOf(store, 'quick');
    assert.deepEqual({ done, felt, pickUp }, { done: null, felt: 4, pickUp: 'Stopped at page two.' });
    assert.deepEqual([session.getState().phase, session.card?.task.id], ['won', 'quick']);
  });

  it('gives the line from before back when the one that was typed is taken out again, whatever was done meanwhile', async () => {
    const { session, store } = await onWinScreen({ tasks: [{ ...PACKING, pickUp: 'The blue bag.' }] });
    await session.noteAnswers(null, 'The red bag.');
    await session.minis.tick('packing', 2, true);
    await session.keep(null, '');
    assert.equal((await noteOf(store, 'packing')).pickUp, 'The blue bag.');
  });

  it('gives that line back also after another one could not be saved', async () => {
    const store = new StubbornStore({ tasks: [{ ...QUICK, pickUp: 'Page one.' }], progress: OPENED_TODAY });
    const { session } = await onWinScreen({ store });
    await session.noteAnswers(null, 'Page two.');
    store.refusing = true;
    await session.noteAnswers(null, 'Page three.');
    store.refusing = false;
    await session.noteAnswers(null, '');
    assert.equal((await noteOf(store, 'quick')).pickUp, 'Page one.');
  });

  const meanwhile: [string, string, string][] = [
    ['a line that was written in the note meanwhile when the typed one is taken out again', 'Page two.', 'Page three.'],
    ['none when it was taken out of the note meanwhile and nothing is typed', '', ''],
  ];
  for (const [what, typed, inNote] of meanwhile) {
    it(`leaves ${what}`, async () => {
      const { session, store } = await onWinScreen({ tasks: [{ ...QUICK, pickUp: 'Page one.' }] });
      await session.noteAnswers(null, typed);
      await writeInNote(store, 'quick', { pickUp: inNote });
      await session.keep(null, '');
      assert.equal((await noteOf(store, 'quick')).pickUp, inNote);
    });
  }

  it('leaves a line that was kept at an earlier win when the task is finished without another', async () => {
    const { session, store } = await onWinScreen({ tasks: [QUICK] });
    await session.noteAnswers(null, 'Page two.');
    await session.keep(null, 'Page two.');
    session.showCard('quick');
    await session.alreadyDone();
    assert.equal((await noteOf(store, 'quick')).pickUp, 'Page two.');
  });

  it('is the only screen that holds any answers', async () => {
    const { session, store } = await openSession({ tasks: [QUICK] });
    await session.noteAnswers(4, 'Stopped at page two.');
    assert.equal((await noteOf(store, 'quick')).pickUp, '');
  });
});

describe('a note that gets another name just as the win screen is answered', () => {
  async function onWinScreenRenamed() {
    const store = new RenamesMeanwhile({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
    const { session } = await onWinScreen({ store });
    store.renameNext(session, 'quick', 'Quick call');
    return { session, store };
  }

  it('has its card leave when it is kept for another time', async () => {
    const { session, store } = await onWinScreenRenamed();
    await session.keep(null, 'Page two.');
    assert.equal((await noteOf(store, 'Quick call')).pickUp, 'Page two.');
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('goes to the archive when it is finished', async () => {
    const { session, store } = await onWinScreenRenamed();
    await session.finish(null, '');
    assert.deepEqual((await store.loadShelves()).archive, ['Quick call']);
  });

  it('has the longer timer for “Keep going”', async () => {
    const { session, store } = await onWinScreenRenamed();
    await session.keepGoing();
    await settle();
    assert.equal((await store.loadTimer())?.task, 'Quick call');
  });
});

describe('“Not today”', () => {
  it('puts the task away until tomorrow, counts it once and takes its card out', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.notToday();
    const { reviewOn, deferrals } = await noteOf(store, 'quick');
    assert.deepEqual({ reviewOn, deferrals }, { reviewOn: TOMORROW, deferrals: 1 });
    assert.deepEqual(runIds(session), ['urgent']);
    assert.equal(session.getState().status, 'Back tomorrow');
  });

  it('said of a task that is not on screen takes its card out too, once nothing is being worked', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    session.start();
    await session.postpone('urgent', TODAY);
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
    await session.didIt();
    await session.keep(null, '');
    assert.deepEqual(runIds(session), ['quick']);
    assert.equal((await noteOf(store, 'urgent')).reviewOn, TOMORROW);
  });

  it('never touches the plan', async () => {
    const { session, store } = await openSession({ tasks: [URGENT], blocks: [block('urgent', '14:00')] });
    const { plan } = store;
    await session.notToday();
    assert.deepEqual(session.day.rows().map((row) => row.kind), ['free']);
    await session.undoNotToday();
    assert.deepEqual(session.day.rows().map((row) => row.kind), ['free', 'block', 'free']);
    assert.equal(store.plan, plan);
  });

  describe('can be undone', () => {
    it('with the task and the run as they were', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
      await session.notToday();
      assert.equal(session.getState().canUndo, true);
      await session.undoNotToday();
      const { reviewOn, deferrals, lastDeferred } = await noteOf(store, 'quick');
      assert.deepEqual({ reviewOn, deferrals, lastDeferred }, { reviewOn: null, deferrals: 0, lastDeferred: null });
      assert.deepEqual(runIds(session), ['quick', 'urgent']);
      assert.equal(session.getState().canUndo, false);
    });

    it('with the words written in the note meanwhile, in the note and on the card', async () => {
      const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
      await session.notToday();
      await writeInNote(store, 'quick', { title: 'Quick call', pickUp: 'Ask for Ana.' });
      await session.noteChanged('quick');
      assert.equal(session.getState().canUndo, true);
      await session.undoNotToday();
      assert.equal((await noteOf(store, 'quick')).pickUp, 'Ask for Ana.');
      assert.equal(session.card?.task.title, 'Quick call');
    });

    it('while a sheet is opened and closed, since the status line still announces it', async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK] });
      await session.notToday();
      session.openSheet('capture');
      session.closeSheet();
      assert.equal(session.getState().canUndo, true);
    });

    const waiting = makeTask({ id: 'held', title: 'Held', reviewOn: '2026-12-20' });
    const movesOn: [string, (session: Awaited<ReturnType<typeof openSession>>['session']) => Promise<unknown> | void][] = [
      ['the timer starts', (session) => session.start()],
      ['a thought is caught', (session) => session.capture('Buy stamps')],
      ['a task is brought into today', (session) => session.bringToday(waiting)],
      ['the day is made smaller', (session) => session.setEnergy('low')],
      ['a task changes', (session) => session.expect(8)],
    ];
    for (const [what, act] of movesOn) {
      it(`no longer once ${what}`, async () => {
        const { session, store } = await openSession({ tasks: [URGENT, QUICK, waiting] });
        await session.notToday();
        await act(session);
        assert.equal(session.getState().canUndo, false);
        const run = runIds(session);
        await session.undoNotToday();
        assert.deepEqual(runIds(session), run);
        assert.equal((await noteOf(store, 'quick')).reviewOn, TOMORROW);
      });
    }
  });
});

describe('“I’m stuck”', () => {
  it('“scared” makes the card a two-minute look and marks the task as dreaded', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.stuck('scared');
    assert.equal(session.card?.seconds, 120);
    assert.match(session.card?.step ?? '', /Only look/);
    assert.equal(session.card?.dreaded, true);
    assert.equal((await noteOf(store, 'urgent')).flaggedDread, true);
  });

  it('“no energy” lowers the day’s energy', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.stuck('noEnergy');
    assert.equal(session.getState().progress.energy, 'low');
  });

  it('gives a step that stands for no mini task, so “I did it” cannot tick one', async () => {
    const { session } = await openSession({ tasks: [PACKING] });
    assert.equal(session.card?.miniIndex, 1);
    await session.stuck('tooBig');
    assert.equal(session.card?.miniIndex, null);
  });

  it('asks the assistant for less than the step on the card, which may be a mini task', async () => {
    const asked: string[] = [];
    const helpful: AiProvider = {
      id: 'local',
      complete: async ({ user }) => {
        asked.push(user);
        return '{"step": "Pick up one shirt."}';
      },
    };
    const { session } = await openSession({ tasks: [PACKING], assistant: helpful });
    await session.stuck('tooBig');
    assert.equal(session.card?.step, 'Pick up one shirt.');
    await session.stuck('tooBig');
    assert.match(asked[0] ?? '', /<current_step>Fold the shirts</);
    assert.match(asked[1] ?? '', /<current_step>Pick up one shirt\.</);
  });

  it('keeps the built-in answer when the assistant fails', async () => {
    const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('offline')) };
    const { session } = await openSession({ tasks: [URGENT], assistant: failing });
    await session.stuck('tooBig');
    assert.match(session.card?.step ?? '', /name the first part/);
  });

  it('leaves the card the person has gone on to alone when the assistant answers late', async () => {
    const slow: AiProvider = { id: 'local', complete: () => settle().then(() => '{"step": "Pick up one shirt."}') };
    const { session } = await openSession({ tasks: [PACKING, URGENT, QUICK], assistant: slow, progress: STRONG_DAY });
    const answering = session.stuck('tooBig');
    await session.another();
    const onScreen = session.card;
    session.start();
    await answering;
    assert.equal(session.card?.step, onScreen?.step);
    assert.equal(session.getState().phase, 'running');
  });
});
