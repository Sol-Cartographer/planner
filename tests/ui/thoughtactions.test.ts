import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { LATER, OPENED_TODAY, StubbornStore, TellsFirst, URGENT, openSession, runIds } from './sessions.ts';

const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('No key is set.')) };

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
