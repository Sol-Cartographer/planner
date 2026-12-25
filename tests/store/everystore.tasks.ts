import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { moveMiniTask, renameMiniTask } from '../../src/core/minitasks.ts';
import { finishTask } from '../../src/core/tasks.ts';
import { planMoves } from '../../src/core/tidy.ts';
import type { Task } from '../../src/core/types.ts';
import type { MemorySeed } from '../../src/store/memory.ts';
import type { Store } from '../../src/store/store.ts';
import { TODAY, makeTask } from '../helpers.ts';

type MakeStore = (seed?: MemorySeed) => Store;

/** A store may hand its tasks out in any order. */
const idsOf = (tasks: readonly Task[]) => tasks.map(({ id }) => id).sort();

/** A shelf may name its notes in any order too. */
async function shelvesOf(store: Store) {
  const { tasks, archive } = await store.loadShelves();
  return { tasks: [...tasks].sort(), archive: [...archive].sort() };
}

async function taskIn(store: Store, id: string): Promise<Task | undefined> {
  return (await store.loadTasks()).find((task) => task.id === id);
}

const fail = () => {
  throw new Error('no');
};

/** What every store promises about tasks, wherever it keeps them. Run against each, so that they cannot drift apart. */
export function testTasksOfEveryStore(makeStore: MakeStore): void {
  describe('creating a task', () => {
    it('keeps it, complete', async () => {
      const store = makeStore();
      const created = await store.createTask({ title: ' Call: the bank ' }, TODAY);
      assert.equal(created.id, 'Call the bank');
      assert.equal(created.title, 'Call: the bank');
      assert.equal(created.step, 'Find the number for the bank. You can stop there.');
      assert.equal(created.minutes, null);
      assert.equal(created.created, TODAY);
      assert.deepEqual(await store.loadTasks(), [created]);
    });

    it('never gives it the name of another, on either shelf', async () => {
      const store = makeStore({ tasks: [makeTask({ id: 'Call Sam', done: TODAY }), makeTask({ id: 'Pay' })], archived: ['Call Sam'] });
      assert.equal((await store.createTask({ title: 'call sam' }, TODAY)).id, 'call sam 2');
      assert.equal((await store.createTask({ title: 'Pay' }, TODAY)).id, 'Pay 2');
      assert.deepEqual(await shelvesOf(store), { tasks: ['Pay', 'Pay 2', 'call sam 2'], archive: ['Call Sam'] });
    });

    it('hands out a copy, so that altering it alters nothing here', async () => {
      const store = makeStore();
      const created = await store.createTask({ title: 'Tax upload', miniTasks: ['Find the letter'] }, TODAY);
      created.title = 'Altered';
      created.miniTasks[0]!.done = true;
      const kept = await taskIn(store, 'Tax upload');
      assert.equal(kept?.title, 'Tax upload');
      assert.equal(kept?.miniTasks[0]?.done, false);
    });
  });

  describe('changing a task', () => {
    const letter = { text: 'Find the letter', done: false, remarks: ['  in the blue folder'] };
    const sam = { text: 'Ask Sam', done: false, remarks: ['  about line 4', '', '  and the fee'] };
    const tax = makeTask({ id: 'Tax upload', title: 'Tax upload', miniTasks: [letter, sam] });
    const other = makeTask({ id: 'Pay' });

    it('hands the change the task as it is kept, keeps the answer and gives it back', async () => {
      const store = makeStore({ tasks: [tax, other] });
      const changed = await store.changeTask('Tax upload', (task) => {
        assert.deepEqual(task, tax);
        return finishTask(task, TODAY);
      });
      assert.deepEqual(changed, { ...tax, done: TODAY });
      assert.deepEqual(await taskIn(store, 'Tax upload'), changed);
      assert.deepEqual(await taskIn(store, 'Pay'), other);
    });

    it('builds on the change before it, also when both are made at once', async () => {
      const store = makeStore({ tasks: [tax] });
      const why = (words: string) => (task: Task) => ({ ...task, why: `${task.why}${words}` });
      await Promise.all([store.changeTask('Tax upload', why('a')), store.changeTask('Tax upload', why('b'))]);
      assert.equal((await taskIn(store, 'Tax upload'))?.why, 'ab');
    });

    it('keeps a task under its own id, whatever the change says', async () => {
      const store = makeStore({ tasks: [tax] });
      assert.equal((await store.changeTask('Tax upload', (task) => ({ ...task, id: 'Other' })))?.id, 'Tax upload');
      assert.deepEqual(idsOf(await store.loadTasks()), ['Tax upload']);
    });

    it('takes a change that alters the task it is handed', async () => {
      const store = makeStore({ tasks: [tax] });
      await store.changeTask('Tax upload', (task) => Object.assign(task, { why: 'The refund.' }));
      assert.equal((await taskIn(store, 'Tax upload'))?.why, 'The refund.');
    });

    it('carries the remarks of a mini task through a rename and a move in one go', async () => {
      const store = makeStore({ tasks: [tax] });
      const changed = await store.changeTask('Tax upload', (task) => moveMiniTask(renameMiniTask(task, 0, 'Get the letter'), 0, 1));
      assert.deepEqual(changed?.miniTasks, [sam, { ...letter, text: 'Get the letter' }]);
    });

    it('is refused for a task that is not there, and makes none', async () => {
      const store = makeStore({ tasks: [other] });
      assert.equal(await store.changeTask('Tax upload', (task) => task), null);
      assert.deepEqual(idsOf(await store.loadTasks()), ['Pay']);
    });

    it('leaves the task as it was when the change fails', async () => {
      const store = makeStore({ tasks: [tax] });
      await assert.rejects(store.changeTask('Tax upload', fail));
      assert.deepEqual(await store.loadTasks(), [tax]);
    });

    it('never moves its note, not even by finishing it or opening it again', async () => {
      const filed = makeTask({ id: 'filed', done: TODAY });
      const store = makeStore({ tasks: [other, filed], archived: ['filed'] });
      await store.changeTask('Pay', (task) => finishTask(task, TODAY));
      await store.changeTask('filed', (task) => ({ ...task, done: null }));
      assert.deepEqual(await shelvesOf(store), { tasks: ['Pay'], archive: ['filed'] });
    });
  });

  describe('trashing a task', () => {
    const open = makeTask({ id: 'Pay', why: 'It is due.' });
    const filed = makeTask({ id: 'Call Sam', done: TODAY });

    it('takes it away, and undoing that puts it back as it was, on its own shelf', async () => {
      const store = makeStore({ tasks: [open, filed], archived: ['Call Sam'] });
      for (const task of [open, filed]) {
        const putBack = await store.trashTask(task.id);
        assert.equal(await taskIn(store, task.id), undefined);
        await putBack?.();
        assert.deepEqual(await taskIn(store, task.id), task);
      }
      assert.deepEqual(await shelvesOf(store), { tasks: ['Pay'], archive: ['Call Sam'] });
    });

    it('puts it back under the next free name when another has taken its own', async () => {
      const store = makeStore({ tasks: [open] });
      const putBack = await store.trashTask('Pay');
      await store.createTask({ title: 'Pay' }, TODAY);
      await putBack?.();
      assert.deepEqual(idsOf(await store.loadTasks()), ['Pay', 'Pay 2']);
      assert.equal((await taskIn(store, 'Pay 2'))?.why, 'It is due.');
    });

    it('is refused for a task that is not there', async () => {
      assert.equal(await makeStore().trashTask('Pay'), null);
    });
  });

  describe('the two shelves', () => {
    const open = makeTask({ id: 'open' });
    const finished = makeTask({ id: 'finished', done: TODAY });
    const filed = makeTask({ id: 'filed', done: '2026-12-01' });

    it('are both read', async () => {
      const store = makeStore({ tasks: [open, finished, filed], archived: ['filed'] });
      assert.deepEqual(idsOf(await store.loadTasks()), ['filed', 'finished', 'open']);
      assert.deepEqual(await shelvesOf(store), { tasks: ['finished', 'open'], archive: ['filed'] });
    });

    it('take a note from each other and leave its task as it was', async () => {
      const store = makeStore({ tasks: [open, finished] });
      assert.equal(await store.moveTask('finished', 'archive'), true);
      assert.deepEqual(await shelvesOf(store), { tasks: ['open'], archive: ['finished'] });
      assert.deepEqual(await taskIn(store, 'finished'), finished);
      assert.equal(await store.moveTask('finished', 'tasks'), true);
      assert.deepEqual(await shelvesOf(store), { tasks: ['finished', 'open'], archive: [] });
    });

    it('refuse a note that does not exist or is there already', async () => {
      const store = makeStore({ tasks: [open, filed], archived: ['filed'] });
      assert.equal(await store.moveTask('missing', 'archive'), false);
      assert.equal(await store.moveTask('open', 'tasks'), false);
      assert.equal(await store.moveTask('filed', 'archive'), false);
      assert.deepEqual(await shelvesOf(store), { tasks: ['open'], archive: ['filed'] });
    });

    it('hold every note where it belongs once the planned moves are made', async () => {
      const reopened = makeTask({ id: 'reopened' });
      const store = makeStore({ tasks: [open, finished, filed, reopened], archived: ['filed', 'reopened'] });
      const moves = planMoves(await store.loadTasks(), await store.loadShelves());
      for (const id of moves.toArchive) await store.moveTask(id, 'archive');
      for (const id of moves.toTasks) await store.moveTask(id, 'tasks');
      assert.deepEqual(await shelvesOf(store), { tasks: ['open', 'reopened'], archive: ['filed', 'finished'] });
    });
  });
}
