import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import type { TaskEdit } from '../../src/core/tasks.ts';
import type { Task } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY, makeTask } from '../helpers.ts';
import {
  LATER,
  OPENED_TODAY,
  PACKING,
  QUICK,
  STRONG_DAY,
  StubbornStore,
  TellsFirst,
  URGENT,
  noteOf,
  openSession,
  runIds,
  writeInNote,
} from './sessions.ts';

const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('No key is set.')) };

/** What the edit sheet hands back for a task when these fields were changed on it. */
const edited = (task: Task, changes: Partial<TaskEdit>): TaskEdit => ({
  title: task.title,
  step: task.step,
  due: task.due ?? '',
  minutes: task.minutes,
  urgency: task.urgency,
  ...changes,
});

describe('a sheet', () => {
  it('closes when its own key is pressed again, and gives way to another', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.toggleSheet('capture');
    session.toggleSheet('stuck');
    assert.equal(session.getState().sheet, 'stuck');
    session.toggleSheet('stuck');
    assert.equal(session.getState().sheet, null);
  });

  it('opens about any task, also one put away, as its note has it by now', async () => {
    const away = makeTask({ id: 'away', title: 'Away', reviewOn: '2026-12-20' });
    const { session, store } = await openSession({ tasks: [URGENT, away] });
    await writeInNote(store, 'away', { title: 'Far away' });
    await session.openAbout('edit', 'away');
    assert.equal(session.getState().sheet, 'edit');
    assert.equal(session.subject?.title, 'Far away');
  });

  it('opens with what is known when the note cannot be read just now', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.refusing = true;
    await session.openAbout('minis', 'urgent');
    assert.equal(session.subject?.title, 'Urgent');
  });

  it('does not open about a note that is gone', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await store.trashTask('urgent');
    await session.openAbout('plan', 'urgent');
    assert.equal(session.getState().sheet, null);
  });

  it('is about nothing once it is closed, however it was closed', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    const block = { day: TODAY, time: '14:00', minutes: 30, taskId: 'urgent' };
    const about = () => {
      const { subject, blockOpen, gap } = session.getState();
      return [subject, blockOpen, gap];
    };
    await session.openAbout('edit', 'urgent');
    session.closeSheet();
    assert.deepEqual(about(), [null, null, null]);

    session.day.openBlock(block);
    assert.deepEqual(about(), [null, block, null]);
    session.day.openGap({ day: TODAY, start: 840, end: 900 });
    assert.deepEqual(about(), [null, null, { day: TODAY, start: 840, end: 900 }]);
    session.setMode('full');
    assert.deepEqual(about(), [null, null, null]);
  });

  const PLANNED = { day: TODAY, time: '14:00', minutes: 30, taskId: 'urgent' };
  const saves: [string, (session: FocusSession) => Promise<unknown>][] = [
    ['a thought is being saved', (session) => session.capture('Buy stamps')],
    ['a task is being planned', (session) => session.day.plan('quick', { day: TODAY, time: '15:00', minutes: 15 })],
    ['a block is being taken off', (session) => session.day.removeBlock(PLANNED)],
    ['a card is being made smaller', (session) => session.stuck('tooBig')],
  ];
  for (const [what, save] of saves) {
    it(`stays when it was opened while ${what}, and the one that asked closes`, async () => {
      const { session } = await openSession({ tasks: [URGENT, QUICK], blocks: [PLANNED] });
      session.openSheet('capture');
      await save(session);
      assert.equal(session.getState().sheet, null);

      session.openSheet('capture');
      const saving = save(session);
      session.openSheet('look');
      await saving;
      assert.equal(session.getState().sheet, 'look');
    });
  }
});

describe('editing a task', () => {
  it('changes the note and the card, and says so', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await session.edit(URGENT, edited(URGENT, { title: 'Really urgent', due: '2026-12-20', minutes: 40, urgency: 9 }));
    const { title, due, minutes, urgency } = await noteOf(store, 'urgent');
    assert.deepEqual({ title, due, minutes, urgency }, { title: 'Really urgent', due: '2026-12-20', minutes: 40, urgency: 9 });
    assert.equal(session.card?.task.title, 'Really urgent');
    assert.equal(session.getState().status, 'Card changed');
  });

  it('keeps what was written in the note while the sheet was open, in every field that was left alone', async () => {
    const { session, store } = await openSession({ tasks: [URGENT] });
    await writeInNote(store, 'urgent', { due: '2026-12-31', step: 'Ring them.', pickUp: 'Page two.' });
    await session.edit(URGENT, edited(URGENT, { title: 'Really urgent' }));
    const { title, due, step, pickUp } = await noteOf(store, 'urgent');
    assert.deepEqual({ title, due, step, pickUp }, { title: 'Really urgent', due: '2026-12-31', step: 'Ring them.', pickUp: 'Page two.' });
  });

  it('does nothing at all when nothing was changed on the sheet', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    const before = session.getState();
    await session.edit(URGENT, edited(URGENT, {}));
    assert.equal(session.getState(), before);
  });

  it('leaves the sheet as it is, since the save can come after it was closed or another was opened', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    session.openSheet('capture');
    await session.edit(URGENT, edited(URGENT, { title: 'Really urgent' }));
    assert.equal(session.getState().sheet, 'capture');
  });

  it('gives the card its own step again after “I’m stuck” made that smaller', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.stuck('tooBig');
    await session.edit(URGENT, edited(URGENT, { title: 'Really urgent' }));
    assert.equal(session.card?.step, 'Open the file.');
    assert.equal(session.getState().status, 'Card changed');
  });

  it('does not take a tick that was made at the same moment off the card', async () => {
    const { session } = await openSession({ tasks: [PACKING] });
    await Promise.all([session.edit(PACKING, edited(PACKING, { title: 'Pack' })), session.minis.tick('packing', 1, true)]);
    assert.equal(session.card?.task.title, 'Pack');
    assert.equal(session.card?.step, 'Weigh the bag');
  });

  it('says nothing over the card when it was about another task', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.edit(URGENT, edited(URGENT, { title: 'Really urgent' }));
    assert.equal((await noteOf(store, 'urgent')).title, 'Really urgent');
    assert.equal(session.getState().run[1]?.task.title, 'Really urgent');
    assert.equal(session.getState().status, 'One small beginning');
  });
});

describe('letting go of a task', () => {
  it('puts the note in the trash and takes its card out, with no reward', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK] });
    await session.openAbout('edit', 'quick');
    await session.letGo('quick');
    assert.deepEqual((await store.loadTasks()).map((task) => task.id), ['urgent']);
    assert.deepEqual(runIds(session), ['urgent']);
    const { status, undoLine, sheet, progress } = session.getState();
    assert.deepEqual({ status, undoLine, sheet }, { status: 'Let go', undoLine: '“Quick” is in the trash', sheet: null });
    assert.equal(progress.timber, 0);
  });

  it('leaves its blocks in the plan, where they do not count', async () => {
    const blocks = [{ day: TODAY, time: '14:00', minutes: 30, taskId: 'quick' }];
    const { session, store } = await openSession({ tasks: [URGENT, QUICK], blocks });
    const { plan } = store;
    await session.letGo('quick');
    assert.equal(store.plan, plan);
    assert.deepEqual(session.day.rows().map((row) => row.kind), ['free']);
  });

  it('can be undone: the note, the task and the card are where they were', async () => {
    const { session, store } = await openSession({ tasks: [URGENT, QUICK, LATER], progress: STRONG_DAY });
    await session.letGo('urgent');
    assert.deepEqual(runIds(session), ['quick', 'later']);
    await session.undo();
    assert.deepEqual((await store.loadTasks()).map((task) => task.id), ['urgent', 'quick', 'later']);
    assert.deepEqual(session.getState().tasks.map((task) => task.id), ['urgent', 'quick', 'later']);
    assert.deepEqual(runIds(session), ['quick', 'urgent', 'later']);
    assert.equal(session.getState().undoLine, null);
  });

  it('goes and comes back the same when the app tells of the note before the store has answered', async () => {
    const store = new TellsFirst({ tasks: [URGENT, QUICK], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.tell = (id) => session.noteChanged(id);
    await session.letGo('quick');
    assert.equal(session.getState().status, 'Let go');
    await session.undo();
    assert.deepEqual(session.getState().tasks.map((task) => task.id), ['urgent', 'quick']);
    assert.deepEqual(runIds(session), ['quick', 'urgent']);
  });

  it('does nothing but say so when the note cannot be moved', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    session.start();
    store.refusing = true;
    await session.letGo('urgent');
    assert.equal(session.getState().phase, 'running');
    assert.equal(session.getState().undoLine, null);
    assert.match(session.getState().problem ?? '', /could not be saved/);
  });
});

describe('catching a thought', () => {
  it('makes the first thought of an empty planner the first card', async () => {
    const { session, store } = await openSession();
    await session.capture('  call the vet  ');
    assert.equal(session.card?.task.title, 'call the vet');
    assert.equal(session.card?.step, 'Find the number for the vet. You can stop there.');
    assert.equal(session.getState().status, 'Your first card');
    assert.deepEqual(await store.loadTray(), []);
  });

  it('puts it in today’s run while there is room, and away otherwise, with the card on screen where it was', async () => {
    const { session } = await openSession({ tasks: [URGENT] });
    await session.capture('one');
    assert.equal(session.getState().status, 'Saved. It is in today’s run.');
    await session.capture('two');
    await session.capture('three');
    assert.equal(session.getState().status, 'Saved. It is put away for now.');
    assert.equal(session.card?.task.id, 'urgent');
  });

  it('does not call an older task “your first card” when every card had been put off', async () => {
    const { session } = await openSession({ tasks: [URGENT, LATER], progress: { ...OPENED_TODAY, energy: 'low' } });
    await session.notToday();
    await session.capture('Buy stamps');
    assert.equal(session.card?.task.id, 'later');
    assert.equal(session.getState().status, 'Saved. It is put away for now.');
  });

  it('remembers the note it was sent from', async () => {
    const { session } = await openSession();
    await session.capture('Check the lease', 'Projects/Flat.md');
    assert.equal(session.card?.task.source, 'Projects/Flat.md');
  });

  it('takes the first step from the assistant, and the thought as written when that fails', async () => {
    const reply = '[{"title": "Call the vet", "step": "Find the number.", "minutes": 10}]';
    const helpful: AiProvider = { id: 'local', complete: async () => reply };
    const first = await openSession({ assistant: helpful });
    await first.session.capture('vet!!');
    assert.equal(first.session.card?.step, 'Find the number.');

    const second = await openSession({ assistant: failing });
    await second.session.capture('Call the vet');
    assert.equal(second.session.card?.task.title, 'Call the vet');
  });

  it('makes one task of it, also when the app tells of the new note before the store has answered', async () => {
    const store = new TellsFirst({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.tell = (id) => session.noteChanged(id);
    await session.capture('Buy stamps');
    assert.deepEqual(session.getState().tasks.map((task) => task.id), ['urgent', 'Buy stamps']);
    assert.deepEqual(runIds(session), ['urgent', 'Buy stamps']);
  });

  it('says when it could not be saved, so that the words can stay in the field', async () => {
    const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    session.openSheet('capture');
    store.refusing = true;
    assert.equal(await session.capture('Buy stamps'), false);
    assert.equal(session.getState().sheet, 'capture');
    store.refusing = false;
    assert.equal(await session.capture('Buy stamps'), true);
    assert.equal(session.getState().problem, null);
  });
});

describe('the tray', () => {
  it('is swept into tasks on opening, for thoughts added from outside the app', async () => {
    const { session, store } = await openSession({ tray: ['Call the vet', 'Renew the gym', 'Call the vet'] });
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(session.getState().tasks.map((task) => task.title), ['Call the vet', 'Renew the gym', 'Call the vet']);
    assert.deepEqual(session.getState().tray, []);
  });

  it('makes tasks of the thoughts as written when the assistant fails', async () => {
    const { session, store } = await openSession({ tray: ['vet!!', 'gym'], assistant: failing });
    assert.deepEqual(session.getState().tasks.map((task) => task.title), ['vet!!', 'gym']);
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.getState().sorting, false);
  });

  it('has a task for every thought, also when the assistant would make one of them all', async () => {
    const merging: AiProvider = { id: 'local', complete: async () => '[{"title": "Errands", "step": "Make a list.", "minutes": 10}]' };
    const { session } = await openSession({ tray: ['Call Sam', 'Buy milk', 'Renew passport'], assistant: merging });
    assert.equal(session.getState().tasks.length, 3);
  });

  it('that cannot be written stops the sweep, so that one thought is doubled at most, and says so', async () => {
    const store = new MemoryStore({ tray: ['Call Sam', 'Buy milk'], progress: OPENED_TODAY });
    store.removeFromTray = () => Promise.reject(new Error('The file is locked.'));
    const { session } = await openSession({ store });
    assert.deepEqual(session.getState().tasks.map((task) => task.title), ['Call Sam']);
    assert.deepEqual(session.getState().tray, ['Call Sam', 'Buy milk']);
    assert.match(session.getState().problem ?? '', /could not be saved/);
  });

  it('gives one thought up for a task, or drops it, on request', async () => {
    const store = new StubbornStore({ tray: ['Call the vet', 'Renew the gym'], progress: OPENED_TODAY });
    store.refusing = true;
    const { session } = await openSession({ store });
    store.refusing = false;
    await session.makeTask('Call the vet');
    assert.equal(session.card?.task.title, 'Call the vet');
    await session.dropThought('Renew the gym');
    assert.deepEqual(await store.loadTray(), []);
    assert.equal(session.getState().tasks.length, 1);
  });
});
