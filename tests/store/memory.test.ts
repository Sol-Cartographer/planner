import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_MINUTES, finishTask } from '../../src/core/tasks.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Appointment } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { Store } from '../../src/store/store.ts';
import { TODAY, makeTask } from '../helpers.ts';

describe('MemoryStore', () => {
  it('starts empty, with the default progress', async () => {
    const store: Store = new MemoryStore();
    assert.deepEqual(await store.loadTasks(), []);
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(await store.loadAppointments(TODAY), []);
    assert.deepEqual(await store.loadProgress(), DEFAULT_PROGRESS);
  });

  it('starts with what it was seeded with', async () => {
    const task = makeTask({ id: 'seeded' });
    const progress = { ...DEFAULT_PROGRESS, timber: 4 };
    const store = new MemoryStore({ tasks: [task], tray: ['a thought'], progress });
    assert.deepEqual(await store.loadTasks(), [task]);
    assert.deepEqual(await store.loadTray(), ['a thought']);
    assert.deepEqual(await store.loadProgress(), progress);
  });

  it('is not changed by later changes to its seed', async () => {
    const tasks = [{ ...makeTask({ id: 'seeded', title: 'Before' }) }];
    const tray = ['a thought'];
    const store = new MemoryStore({ tasks, tray });
    tasks[0]!.title = 'After';
    tasks.push(makeTask({ id: 'added-later' }));
    tray.push('another');
    assert.deepEqual(
      (await store.loadTasks()).map((task) => task.title),
      ['Before'],
    );
    assert.deepEqual(await store.loadTray(), ['a thought']);
  });

  describe('tasks', () => {
    it('creates a complete task and keeps it', async () => {
      const store = new MemoryStore();
      const created = await store.createTask({ title: ' Call: the bank ' }, TODAY);
      assert.equal(created.id, 'Call the bank');
      assert.equal(created.title, 'Call: the bank');
      assert.equal(created.step, 'Find the number for the bank. You can stop there.');
      assert.equal(created.minutes, DEFAULT_MINUTES);
      assert.equal(created.created, TODAY);
      assert.deepEqual(await store.loadTasks(), [created]);
    });

    it('gives tasks with the same title different ids', async () => {
      const store = new MemoryStore({ tasks: [makeTask({ id: 'Call Sam' })] });
      const second = await store.createTask({ title: 'Call Sam' }, TODAY);
      const third = await store.createTask({ title: 'Call Sam' }, TODAY);
      assert.equal(second.id, 'Call Sam 2');
      assert.equal(third.id, 'Call Sam 3');
      assert.equal((await store.loadTasks()).length, 3);
    });

    it('replaces a saved task by id and keeps the order', async () => {
      const store = new MemoryStore({
        tasks: [makeTask({ id: 'a' }), makeTask({ id: 'b' }), makeTask({ id: 'c' })],
      });
      await store.saveTask(finishTask(makeTask({ id: 'b' }), TODAY));
      const tasks = await store.loadTasks();
      assert.deepEqual(
        tasks.map((task) => [task.id, task.done]),
        [
          ['a', null],
          ['b', TODAY],
          ['c', null],
        ],
      );
    });

    it('adds a saved task whose id is new', async () => {
      const store = new MemoryStore({ tasks: [makeTask({ id: 'a' })] });
      await store.saveTask(makeTask({ id: 'b' }));
      assert.deepEqual(
        (await store.loadTasks()).map((task) => task.id),
        ['a', 'b'],
      );
    });

    it('hands out copies, so a change takes effect only when it is saved', async () => {
      const store = new MemoryStore();
      const created = await store.createTask({ title: 'Call Sam' }, TODAY);
      created.title = 'Changed without saving';
      const [loaded] = await store.loadTasks();
      assert.equal(loaded?.title, 'Call Sam');

      if (loaded !== undefined) loaded.title = 'Also changed without saving';
      assert.equal((await store.loadTasks())[0]?.title, 'Call Sam');
    });

    it('keeps a copy of what is saved', async () => {
      const store = new MemoryStore();
      const task = { ...makeTask({ id: 'a', title: 'Saved' }) };
      await store.saveTask(task);
      task.title = 'Changed after saving';
      assert.equal((await store.loadTasks())[0]?.title, 'Saved');
    });
  });

  describe('tray', () => {
    it('keeps thoughts oldest first', async () => {
      const store = new MemoryStore({ tray: ['first'] });
      await store.addToTray('second');
      await store.addToTray(' third ');
      assert.deepEqual(await store.loadTray(), ['first', 'second', 'third']);
    });

    it('does not keep a blank thought', async () => {
      const store = new MemoryStore();
      await store.addToTray('   ');
      assert.deepEqual(await store.loadTray(), []);
    });

    it('removes one copy of a thought, the oldest', async () => {
      const store = new MemoryStore({ tray: ['milk', 'call Sam', 'milk'] });
      await store.removeFromTray('milk');
      assert.deepEqual(await store.loadTray(), ['call Sam', 'milk']);
    });

    it('changes nothing when the thought is not there', async () => {
      const store = new MemoryStore({ tray: ['milk'] });
      await store.removeFromTray('bread');
      assert.deepEqual(await store.loadTray(), ['milk']);
    });

    it('hands out a copy of the tray', async () => {
      const store = new MemoryStore({ tray: ['milk'] });
      (await store.loadTray()).push('not added');
      assert.deepEqual(await store.loadTray(), ['milk']);
    });
  });

  describe('appointments', () => {
    const dentist: Appointment = { day: TODAY, time: '09:30', title: 'Dentist' };
    const lunch: Appointment = { day: TODAY, time: '12:00', title: 'Lunch with Sam' };
    const later: Appointment = { day: '2026-12-16', time: '10:00', title: 'Bank' };

    it('returns the appointments of the day asked for', async () => {
      const store = new MemoryStore({ appointments: [dentist, later, lunch] });
      assert.deepEqual(await store.loadAppointments(TODAY), [dentist, lunch]);
      assert.deepEqual(await store.loadAppointments('2026-12-16'), [later]);
      assert.deepEqual(await store.loadAppointments('2026-12-17'), []);
    });

    it('hands out copies', async () => {
      const store = new MemoryStore({ appointments: [dentist] });
      const [loaded] = await store.loadAppointments(TODAY);
      if (loaded !== undefined) loaded.title = 'Changed';
      assert.deepEqual(await store.loadAppointments(TODAY), [dentist]);
    });
  });

  describe('progress', () => {
    it('keeps what is saved', async () => {
      const store = new MemoryStore();
      const progress = { ...DEFAULT_PROGRESS, timber: 6, stone: 1, lastOpened: TODAY };
      await store.saveProgress(progress);
      assert.deepEqual(await store.loadProgress(), progress);
    });

    it('hands out and keeps copies', async () => {
      const store = new MemoryStore();
      const progress = { ...DEFAULT_PROGRESS, timber: 6 };
      await store.saveProgress(progress);
      progress.timber = 99;
      (await store.loadProgress()).timber = 50;
      assert.equal((await store.loadProgress()).timber, 6);
    });

    it('never changes the shared default', async () => {
      const store = new MemoryStore();
      (await store.loadProgress()).timber = 50;
      assert.equal(DEFAULT_PROGRESS.timber, 0);
    });
  });

  describe('the running timer', () => {
    const timer = newSavedTimer('seeded', 'start', new Date(`${TODAY}T12:00:00`), 300, { timber: 1, stone: 0, reason: 'For starting' });

    it('is absent until one is saved', async () => {
      assert.equal(await new MemoryStore().loadTimer(), null);
    });

    it('starts with the one it was seeded with', async () => {
      assert.deepEqual(await new MemoryStore({ timer }).loadTimer(), timer);
    });

    it('keeps one timer: a newer one takes the place of the older', async () => {
      const store = new MemoryStore({ timer });
      const newer = newSavedTimer('seeded', 'keep-going', new Date(`${TODAY}T12:10:00`), 1500, null);
      await store.saveTimer(newer);
      assert.deepEqual(await store.loadTimer(), newer);
    });

    it('forgets the timer when it is cleared, and clearing nothing is not an error', async () => {
      const store = new MemoryStore({ timer });
      await store.clearTimer();
      await store.clearTimer();
      assert.equal(await store.loadTimer(), null);
    });

    it('hands out and keeps copies, the reward included', async () => {
      const store = new MemoryStore();
      const mine = newSavedTimer('seeded', 'start', new Date(`${TODAY}T12:00:00`), 300, { timber: 1, stone: 0, reason: 'For starting' });
      await store.saveTimer(mine);
      mine.reward!.timber = 99;

      const loaded = await store.loadTimer();
      assert.equal(loaded?.reward?.timber, 1);
      loaded!.reward!.timber = 50;
      assert.equal((await store.loadTimer())?.reward?.timber, 1);
    });
  });

  describe('log', () => {
    it('records every line with its day, in order', async () => {
      const store = new MemoryStore();
      await store.appendLog(TODAY, '10:42 started Reply to the landlord');
      await store.appendLog(TODAY, '10:47 finished Reply to the landlord');
      assert.deepEqual(store.log, [
        { day: TODAY, line: '10:42 started Reply to the landlord' },
        { day: TODAY, line: '10:47 finished Reply to the landlord' },
      ]);
    });
  });
});
