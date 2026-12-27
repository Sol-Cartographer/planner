import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import type { MemoryFiles, Step } from '../../src/store/memoryfiles.ts';
import type { NoteStore } from '../../src/store/notes.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { filesFor, noteStore } from './notefiles.ts';

const pay = makeTask({ id: 'Pay', title: 'Pay the rent', due: '2026-12-24' });
const filed = makeTask({ id: 'Call Sam', done: TODAY });

/** Two notes, one on each shelf, in files that fail at this step for this path. */
function failingAt(failing: Step, at: string): { files: MemoryFiles; store: NoteStore } {
  const files = filesFor({ tasks: [pay, filed], archived: ['Call Sam'], dailyLogs: { '2026-12-14': '- 10:42 started\n' } });
  files.before = (step, path) => {
    if (step === failing && path === at) throw new Error(`cannot ${step}`);
  };
  return { files, store: noteStore(files) };
}

const rate = (task: typeof pay) => ({ ...task, urgency: 8 });

describe('files that fail', () => {
  it('leave a task on the tasks shelf in sight, by its name and nothing else, and the others as ever', async () => {
    const { store } = failingAt('read', 'tasks/Pay.md');
    const [first, second] = await store.loadTasks();
    assert.deepEqual([first?.id, first?.title, first?.due, first?.done], ['Pay', 'Pay', null, null]);
    assert.deepEqual(second, filed);
  });

  it('leave a task in the archive out until it can be read', async () => {
    assert.deepEqual(await failingAt('read', 'archive/Call Sam.md').store.loadTasks(), [pay]);
  });

  it('never have a task written from its name alone: the change reads the note itself', async () => {
    const { files, store } = failingAt('read', 'tasks/Pay.md');
    await store.loadTasks();
    assert.deepEqual(await store.changeTask('Pay', rate), rate(pay));
    assert.match(files.texts.get('tasks/Pay.md')!, /due: 2026-12-24/);
  });

  it('leave a note as it was when it cannot be read or written, and say so', async () => {
    for (const step of ['change', 'write'] as const) {
      const { files, store } = failingAt(step, 'tasks/Pay.md');
      const before = new Map(files.texts);
      await assert.rejects(store.changeTask('Pay', rate), new RegExp(`cannot ${step}`));
      assert.deepEqual(files.texts, before);
    }
  });

  it('leave a thought in the tray when one of its tasks could not be made, and hold up no other', async () => {
    const { store } = failingAt('write', 'tasks/Renew the gym.md');
    for (const thought of ['vet and gym', 'milk']) await store.addToTray(thought);
    const both = store.takeFromTray('vet and gym', [{ title: 'Call the vet' }, { title: 'Renew the gym' }], TODAY);
    const next = store.takeFromTray('milk', [{ title: 'milk' }], TODAY);
    await assert.rejects(both, /cannot write/);
    assert.equal((await next).length, 1);
    assert.deepEqual(await store.loadTray(), ['vet and gym']);
  });

  it('leave a note where it is when it cannot be moved', async () => {
    const { files, store } = failingAt('move', 'tasks/Pay.md');
    assert.equal(await store.moveTask('Pay', 'archive'), false);
    assert.ok(files.texts.has('tasks/Pay.md'));
  });

  it('leave a note where it is when it could not be put back afterwards', async () => {
    const { files, store } = failingAt('read', 'tasks/Pay.md');
    await assert.rejects(store.trashTask('Pay'));
    assert.ok(files.texts.has('tasks/Pay.md'));
  });

  it('hand the timer over all the same when its note cannot be removed, and the next one gets a whole note again', async () => {
    const { files, store } = failingAt('remove', 'timer.md');
    const timer = newSavedTimer('Pay', 'start', new Date('2026-12-15T12:00:00Z'), 300, null);
    await store.saveTimer(timer);
    const whole = files.texts.get('timer.md');
    assert.deepEqual(await store.takeTimer(timer.session), timer);
    assert.equal(await store.loadTimer(), null);
    await store.saveTimer(timer);
    assert.equal(files.texts.get('timer.md'), whole);
  });

  it('leave an old daily log where it is until its lines are in the month’s note', async () => {
    const { files, store } = failingAt('write', 'log/2026-12.md');
    assert.equal(await store.mergeDailyLog('2026-12-14'), false);
    assert.ok(files.texts.has('log/2026-12-14.md'));
    files.before = () => {};
    assert.equal(await store.mergeDailyLog('2026-12-14'), true);
    assert.equal(files.texts.get('log/2026-12.md'), '## 2026-12-14\n\n- 10:42 started\n');
  });

  it('can fail between the two steps of joining a daily log, and trying again adds nothing twice', async () => {
    const { files, store } = failingAt('trash', 'log/2026-12-14.md');
    assert.equal(await store.mergeDailyLog('2026-12-14'), false);
    files.before = () => {};
    assert.equal(await store.mergeDailyLog('2026-12-14'), true);
    assert.equal(files.texts.get('log/2026-12.md'), '## 2026-12-14\n\n- 10:42 started\n');
    assert.deepEqual(files.trashed.map(({ path }) => path), ['log/2026-12-14.md']);
  });
});
