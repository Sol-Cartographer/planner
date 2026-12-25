import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { taskIdAt } from '../../src/store/notes.ts';
import type { NoteStore } from '../../src/store/notes.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { filesFor, noteStore } from './notefiles.ts';

/** Files in which every note says where it is, as the reason its task matters. */
const filesAt = (...paths: string[]) => new MemoryFiles(Object.fromEntries(paths.map((path) => [path, `---\nwhy: ${path}\n---\n`])));

const whyOf = async (store: NoteStore) => (await store.loadTasks()).map(({ id, why }) => [id, why]);

describe('where a task’s note is', () => {
  const NEAREST_FIRST = ['tasks/Pay.md', 'archive/Pay.md', 'tasks/Home/Pay.md', 'archive/2025/Pay.md'];

  it('is on the tasks shelf, or else in the archive, or else where the person filed it', async () => {
    for (const [at, nearest] of NEAREST_FIRST.entries()) {
      const files = filesAt(...NEAREST_FIRST.slice(at));
      const store = noteStore(files);
      assert.equal(await store.pathOf('Pay'), nearest);
      assert.deepEqual(await whyOf(store), [['Pay', nearest]]);
      await store.changeTask('Pay', (task) => ({ ...task, urgency: 8 }));
      const changed = [...files.texts].filter(([, text]) => text.includes('urgency: 8')).map(([path]) => path);
      assert.deepEqual(changed, [nearest]);
    }
  });

  it('is nowhere for a name no note has', async () => {
    assert.equal(await noteStore(filesAt('tasks/Pay.md')).pathOf('Pay rent'), null);
  });

  it('is the first by name of two the person filed in folders of the same shelf', async () => {
    assert.deepEqual(await whyOf(noteStore(filesAt('tasks/Work/Pay.md', 'tasks/Home/Pay.md'))), [['Pay', 'tasks/Home/Pay.md']]);
  });

  it('is the one on the tasks shelf when names differ only in capitals, as file systems see it', async () => {
    assert.deepEqual(await whyOf(noteStore(filesAt('archive/PAY.md', 'tasks/Pay.md'))), [['Pay', 'tasks/Pay.md']]);
  });

  it('stays the same for a note the person filed, which is neither offered for a move nor moved', async () => {
    const store = noteStore(filesAt('tasks/Home/Pay.md'));
    assert.deepEqual(await store.loadShelves(), { tasks: [], archive: [] });
    assert.equal(await store.moveTask('Pay', 'archive'), false);
    assert.equal(await store.pathOf('Pay'), 'tasks/Home/Pay.md');
  });

  it('stays the same when a note of that name is anywhere on the other shelf', async () => {
    for (const taken of ['archive/Pay.md', 'archive/pay.md', 'archive/2025/Pay.md']) {
      const files = filesAt('tasks/Pay.md', taken);
      assert.equal(await noteStore(files).moveTask('Pay', 'archive'), false, taken);
      assert.deepEqual([...files.texts.keys()], ['tasks/Pay.md', taken]);
    }
  });

  it('is under a new name when a note that was filed away has the title already', async () => {
    const store = noteStore(filesAt('tasks/Home/Pay.md', 'archive/2025/pay 2.md'));
    assert.equal((await store.createTask({ title: 'Pay' }, TODAY)).id, 'Pay 3');
  });

  it('is the folder it was in when a filed note comes back from the trash', async () => {
    const files = filesAt('tasks/Home/Pay.md');
    const before = new Map(files.texts);
    const putBack = await noteStore(files).trashTask('Pay');
    assert.deepEqual(files.trashed.map(({ path }) => path), ['tasks/Home/Pay.md']);
    await putBack?.();
    assert.deepEqual(files.texts, before);
  });
});

describe('taskIdAt', () => {
  it('names the task of a note on either shelf, however far in', () => {
    for (const path of ['tasks/Call mum.md', 'archive/Call mum.md', 'tasks/Home/This week/Call mum.md']) assert.equal(taskIdAt(path), 'Call mum', path);
  });

  it('is null for any other file', () => {
    for (const path of ['island.md', 'log/2026-12.md', 'tasks.md', 'tasks/photo.png', 'tasks/Home', 'mytasks/Pay.md', 'Home/tasks/Pay.md']) {
      assert.equal(taskIdAt(path), null, path);
    }
  });
});

describe('what happens in between', () => {
  const pay = makeTask({ id: 'Pay', title: 'Pay' });

  it('is kept: a change builds on the note as it is now, not as it was loaded', async () => {
    const files = filesFor({ tasks: [pay] });
    const store = noteStore(files);
    await store.loadTasks();
    files.texts.set('tasks/Pay.md', files.texts.get('tasks/Pay.md')!.replace('due:', 'due: 2026-12-24').concat('\nAsk Sam first.\n'));
    const changed = await store.changeTask('Pay', (task) => ({ ...task, urgency: 8 }));
    assert.deepEqual(changed, { ...pay, urgency: 8, due: '2026-12-24' });
    assert.match(files.texts.get('tasks/Pay.md')!, /\nAsk Sam first\.\n$/);
  });

  it('can be a move to the other shelf, and the change still finds the note', async () => {
    const files = filesFor({ tasks: [pay] });
    files.before = (step) => {
      if (step === 'change' && files.texts.delete('tasks/Pay.md')) files.texts.set('archive/Pay.md', '---\nwhy: moved\n---\n');
    };
    assert.equal((await noteStore(files).changeTask('Pay', (task) => ({ ...task, urgency: 8 })))?.why, 'moved');
    assert.deepEqual([...files.texts.keys()], ['archive/Pay.md']);
  });

  it('can be a note under the name a new task was to get, which then takes the next', async () => {
    const files = new MemoryFiles();
    files.before = (step, path) => {
      if (step === 'change' && path === 'tasks/Pay.md') files.texts.set(path, 'Mine.');
    };
    assert.equal((await noteStore(files).createTask({ title: 'Pay' }, TODAY)).id, 'Pay 2');
    assert.equal(files.texts.get('tasks/Pay.md'), 'Mine.');
  });

  it('can be the same thought a second time, and both become tasks', async () => {
    const store = noteStore(new MemoryFiles());
    const both = await Promise.all([store.createTask({ title: 'Pay' }, TODAY), store.createTask({ title: 'Pay' }, TODAY)]);
    assert.deepEqual(both.map(({ id }) => id).sort(), ['Pay', 'Pay 2']);
  });
});
