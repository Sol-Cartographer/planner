import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { AiError } from '../../src/ai/provider.ts';
import type { AiProvider } from '../../src/ai/provider.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { FocusSession } from '../../src/ui/session.ts';
import { TODAY } from '../helpers.ts';
import { LATER, OPENED_TODAY, StubbornStore, TellsFirst, URGENT, makeSession, openSession, runIds, settle } from './sessions.ts';

const failing: AiProvider = { id: 'local', complete: () => Promise.reject(new AiError('No key is set.')) };

/** An assistant that is asked and answers only when a test says so, with tasks of these titles. */
function slowAssistant() {
  const asked: Array<(reply: string) => void> = [];
  const assistant: AiProvider = { id: 'local', complete: () => new Promise((resolve) => asked.push(resolve)) };
  const answer = async (...titles: string[]) => {
    asked.shift()?.(JSON.stringify(titles.map((title) => ({ title }))));
    await settle();
  };
  return { assistant, answer };
}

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

  it('makes one task of it, also when the app tells of the new note before the store has answered', async () => {
    const store = new TellsFirst({ tasks: [URGENT], progress: OPENED_TODAY });
    const { session } = await openSession({ store });
    store.tell = (id) => session.noteChanged(id);
    await session.capture('Buy stamps');
    assert.deepEqual(session.getState().tasks.map((task) => task.id), ['urgent', 'Buy stamps']);
    assert.deepEqual(runIds(session), ['urgent', 'Buy stamps']);
  });

  for (const [who, assistant] of [['nobody to sort it', null], ['an assistant', failing]] as const) {
    it(`says when it could not be saved, so that the words can stay in the field, with ${who}`, async () => {
      const store = new StubbornStore({ tasks: [URGENT], progress: OPENED_TODAY });
      const { session } = await openSession({ store, assistant });
      session.openSheet('capture');
      store.refusing = true;
      assert.equal(await session.capture('Buy stamps'), false);
      assert.equal(session.getState().sheet, 'capture');
      store.refusing = false;
      assert.equal(await session.capture('Buy stamps'), true);
      assert.equal(session.getState().problem, null);
    });
  }
});

describe('catching a thought with an assistant', () => {
  it('has it in the tray and closes the sheet before the assistant says anything', async () => {
    const { session, store } = await openSession({ assistant: slowAssistant().assistant });
    session.openSheet('capture');
    assert.equal(await session.capture(' call\nthe vet '), true);
    assert.deepEqual(await store.loadTray(), ['call the vet']);
    const { sheet, status } = session.getState();
    assert.deepEqual({ sheet, status }, { sheet: null, status: 'Saved.' });
  });

  it('makes a task of it once the assistant has answered, and then says where it went', async () => {
    const { assistant, answer } = slowAssistant();
    const { session, store } = await openSession({ assistant });
    await session.capture('vet!!');
    await answer('Call the vet');
    assert.equal(session.card?.task.title, 'Call the vet');
    assert.equal(session.getState().status, 'Your first card');
    assert.deepEqual(await store.loadTray(), []);
  });

  it('makes a task of it as written when the assistant fails', async () => {
    const { session, store } = await openSession({ assistant: failing });
    await session.capture('Call the vet');
    await settle();
    assert.equal(session.card?.task.title, 'Call the vet');
    assert.deepEqual(await store.loadTray(), []);
  });

  it('does not say where it went once something else was said', async () => {
    const { assistant, answer } = slowAssistant();
    const { session } = await openSession({ tasks: [URGENT], assistant });
    await session.capture('vet!!');
    await session.notToday();
    await answer('Call the vet');
    assert.equal(session.getState().tasks.length, 2);
    assert.equal(session.getState().status, 'Back tomorrow');
  });

  it('sorts a second one after the first, and says where that one went', async () => {
    const { assistant, answer } = slowAssistant();
    const { session, store } = await openSession({ assistant });
    await session.capture('vet');
    await session.capture('stamps');
    await answer('Call the vet');
    assert.deepEqual(await store.loadTray(), ['stamps']);
    assert.equal(session.getState().status, 'Saved.');
    await answer('Buy stamps');
    assert.deepEqual(session.getState().tasks.map(({ title }) => title), ['Call the vet', 'Buy stamps']);
    assert.equal(session.getState().status, 'Saved. It is in today’s run.');
  });

  const dealtWith: [string, (session: FocusSession, store: MemoryStore) => Promise<unknown>, string[]][] = [
    ['the person made a task of', (session) => session.makeTask('vet'), ['vet', 'Renew the gym']],
    ['the person dropped', (session) => session.dropThought('vet'), ['Renew the gym']],
    ['another tab took out of the tray', (_, store) => store.takeFromTray('vet', [], TODAY), ['Renew the gym']],
  ];
  for (const [what, deal, titles] of dealtWith) {
    it(`leaves alone what ${what} meanwhile, and goes on with the next`, async () => {
      const { assistant, answer } = slowAssistant();
      const { session, store } = await openSession({ assistant });
      for (const thought of ['vet', 'gym']) await session.capture(thought);
      await deal(session, store);
      await answer('Call the vet');
      await answer('Renew the gym');
      assert.deepEqual(session.getState().tasks.map(({ title }) => title), titles);
      assert.deepEqual(session.getState().tray, []);
    });
  }

  it('remembers the note it was sent from', async () => {
    const { assistant, answer } = slowAssistant();
    const { session } = await openSession({ assistant });
    await session.capture('lease', 'Projects/Flat.md');
    await answer('Check the lease');
    assert.equal(session.card?.task.source, 'Projects/Flat.md');
  });

  it('puts the whole thought into every note made of it when their titles leave words of it out', async () => {
    const { assistant, answer } = slowAssistant();
    const { session, store } = await openSession({ assistant });
    const createTask = mock.method(store, 'createTask');
    await session.capture('Call Sam, 555 0134, and buy milk');
    await answer('Call Sam', 'Buy milk');
    await session.capture('milk, buy');
    await answer('Buy milk');
    const bodies = createTask.mock.calls.map(({ arguments: [draft] }) => draft.body);
    assert.deepEqual(bodies, ['Call Sam, 555 0134, and buy milk', 'Call Sam, 555 0134, and buy milk', undefined]);
  });
});

describe('the tray', () => {
  it('can be read again for a thought that came in while Focus was open', async () => {
    const { session, store } = await openSession();
    store.loadTray = async () => ['Call the vet'];
    await session.readTray();
    assert.deepEqual(session.getState().tray, ['Call the vet']);
  });

  it('is swept into tasks on opening, for thoughts added from outside the app', async () => {
    const { session, store } = await openSession({ tray: ['Call the vet', 'Renew the gym', 'Call the vet'] });
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(session.getState().tasks.map((task) => task.title), ['Call the vet', 'Renew the gym', 'Call the vet']);
    assert.deepEqual(session.getState().tray, []);
  });

  it('has one task for every thought, also when two tabs open at the same time', async () => {
    const store = new MemoryStore({ tray: ['Call the vet', 'Call the vet', 'Renew the gym'], progress: OPENED_TODAY });
    const tabs = [makeSession({ store }), makeSession({ store })];
    await Promise.all(tabs.map(({ session }) => session.open()));
    assert.deepEqual((await store.loadTasks()).map(({ title }) => title).sort(), ['Call the vet', 'Call the vet', 'Renew the gym']);
    assert.deepEqual(tabs.map(({ session }) => session.getState().tray), [[], []]);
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
    const takeFromTray = mock.method(store, 'takeFromTray', () => Promise.reject(new Error('The file is locked.')));
    const { session } = await openSession({ store });
    assert.equal(takeFromTray.mock.callCount(), 1);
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

  it('loses a thought that is dropped, and nothing else is changed or said', async () => {
    const { session } = await openSession({ tasks: [URGENT], assistant: slowAssistant().assistant });
    await session.capture('vet');
    const before = session.getState();
    await session.dropThought('vet');
    assert.deepEqual(session.getState(), { ...before, tray: [] });
  });
});
