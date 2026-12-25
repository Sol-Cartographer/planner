import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import type { Block } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { testDaysOfEveryStore } from './everystore.days.ts';
import { testTasksOfEveryStore } from './everystore.tasks.ts';

const TOMORROW = '2026-12-16';

describe('MemoryStore', () => {
  testTasksOfEveryStore((seed) => new MemoryStore(seed));
  testDaysOfEveryStore((seed) => new MemoryStore(seed));

  it('is not changed by later changes to its seed', async () => {
    const tasks = [{ ...makeTask({ id: 'seeded', miniTasks: [{ text: 'a', done: false }] }) }, makeTask({ id: 'filed' })];
    const seed = { tasks, tray: ['a thought'], archived: ['filed'], dailyLogs: { '2026-12-14': '- 10:42 started\n' } };
    const store = new MemoryStore(seed);
    tasks[0]!.title = 'After';
    tasks[0]!.miniTasks[0]!.done = true;
    tasks.push(makeTask({ id: 'added later' }));
    seed.tray.push('another');
    seed.archived.push('seeded');
    Object.assign(seed.dailyLogs, { '2026-12-13': '- added later\n' });

    assert.deepEqual(await store.loadTasks(), [makeTask({ id: 'seeded', miniTasks: [{ text: 'a', done: false }] }), makeTask({ id: 'filed' })]);
    assert.deepEqual(await store.loadTray(), ['a thought']);
    assert.deepEqual(await store.loadShelves(), { tasks: ['seeded'], archive: ['filed'] });
    assert.deepEqual(await store.loadDailyLogs(), ['2026-12-14']);
  });

  it('hands out copies, so that code which forgets to save a change fails here too', async () => {
    const store = new MemoryStore({
      tasks: [makeTask({ miniTasks: [{ text: 'a', done: false }] })],
      tray: ['milk'],
      appointments: [{ day: TODAY, time: '09:30', title: 'Dentist', minutes: 45 }],
      blocks: [{ day: TODAY, time: '14:00', minutes: 45, taskId: 'task' }],
      timer: newSavedTimer('task', 'start', new Date(`${TODAY}T12:00:00`), 300, { timber: 1, stone: 0, reason: 'For starting' }),
    });
    const loadAll = async () => ({
      tasks: await store.loadTasks(),
      tray: await store.loadTray(),
      appointments: await store.loadAppointments(TODAY, TODAY),
      blocks: await store.loadBlocks(TODAY, TODAY),
      timer: await store.loadTimer(),
    });
    const before = structuredClone(await loadAll());
    const { tasks, tray, appointments, blocks, timer } = await loadAll();
    tasks[0]!.title = 'Altered';
    tasks[0]!.miniTasks[0]!.done = true;
    tray.push('altered');
    appointments[0]!.title = 'Altered';
    blocks[0]!.time = '23:00';
    timer!.reward!.timber = 99;
    assert.deepEqual(await loadAll(), before);
  });

  it('keeps tasks in the order they were seeded, a trashed one that comes back too', async () => {
    const tasks = ['c', 'a', 'b'].map((id) => makeTask({ id }));
    const store = new MemoryStore({ tasks });
    const putBack = await store.trashTask('a');
    await putBack?.();
    assert.deepEqual(await store.loadTasks(), tasks);
  });

  describe('the plan', () => {
    const tax: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'Tax upload' };
    const invoice: Block = { day: TODAY, time: '10:00', minutes: 25, taskId: 'Send the invoice' };

    it('is held as the text of the note', async () => {
      const store = new MemoryStore();
      await store.changeBlocks(TODAY, TODAY, () => [tax, invoice]);
      assert.equal(store.plan, `- ${TODAY} 10:00-10:25 [[Send the invoice]]\n- ${TODAY} 14:00-14:45 [[Tax upload]]\n`);
    });

    it('can be written in by a test as a person would, and the next change starts from that', async () => {
      const store = new MemoryStore({ blocks: [invoice, { ...tax, day: TOMORROW }] });
      store.plan += `- ${TODAY} 18:00-19:00 Gym\n`;
      const gym: Block = { day: TODAY, time: '18:00', minutes: 60, taskId: 'Gym' };
      assert.deepEqual(await store.changeBlocks(TODAY, TODAY, (blocks) => [...blocks, tax]), [invoice, tax, gym]);
    });
  });

  describe('the note that says what is next', () => {
    it('is not there until it is first written, and then holds the last text', async () => {
      const store = new MemoryStore();
      assert.equal(store.next, null);
      await store.saveNext('First\n');
      await store.saveNext('Second\n');
      assert.equal(store.next, 'Second\n');
    });

    it('counts a write only when the text differs from what it says already', async () => {
      const store = new MemoryStore();
      for (const text of ['First\n', 'First\n', 'Second\n', 'First\n']) await store.saveNext(text);
      assert.equal(store.nextWrites, 3);
    });
  });

  describe('the log', () => {
    it('records every line with its day, in order', async () => {
      const store = new MemoryStore();
      await store.appendLog(TODAY, '10:42 started');
      await store.appendLog(TODAY, '10:47 finished');
      assert.deepEqual(store.log, [
        { day: TODAY, line: '10:42 started' },
        { day: TODAY, line: '10:47 finished' },
      ]);
    });

    it('writes each line into its month’s note, under its day', async () => {
      const store = new MemoryStore();
      await store.appendLog('2026-12-14', '10:42 started');
      await store.appendLog(TODAY, '09:01 opened');
      await store.appendLog('2026-12-14', '23:59 finished');
      await store.appendLog('2027-01-01', '08:00 opened');
      assert.deepEqual(
        [...store.logNotes],
        [
          ['2026-12', '## 2026-12-14\n\n- 10:42 started\n- 23:59 finished\n\n## 2026-12-15\n\n- 09:01 opened\n'],
          ['2027-01', '## 2027-01-01\n\n- 08:00 opened\n'],
        ],
      );
    });

    it('takes in an old daily note above what was logged that day since, and trashes it', async () => {
      const store = new MemoryStore({ dailyLogs: { [TODAY]: '- 08:00 opened\n- 08:05 started\n' } });
      await store.appendLog(TODAY, '09:30 started');
      assert.equal(await store.mergeDailyLog(TODAY), true);
      assert.equal(store.logNotes.get('2026-12'), `## ${TODAY}\n\n- 08:00 opened\n- 08:05 started\n- 09:30 started\n`);
      assert.deepEqual(store.trashed, [TODAY]);
      assert.deepEqual(store.log, [{ day: TODAY, line: '09:30 started' }]);
    });
  });
});
