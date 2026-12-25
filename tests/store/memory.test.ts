import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { finishTask } from '../../src/core/tasks.ts';
import { planMoves } from '../../src/core/tidy.ts';
import { newSavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import { MemoryStore } from '../../src/store/memory.ts';
import type { Store } from '../../src/store/store.ts';
import { TODAY, makeTask } from '../helpers.ts';

const TOMORROW = '2026-12-16';

describe('MemoryStore', () => {
  it('starts empty, with the default progress', async () => {
    const store: Store = new MemoryStore();
    assert.deepEqual(await store.loadTasks(), []);
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(await store.loadAppointments(TODAY, TODAY), []);
    assert.deepEqual(await store.loadBlocks(TODAY, TODAY), []);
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
      assert.equal(created.minutes, null);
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

    it('copies the mini tasks too, so ticking one takes effect only when the task is saved', async () => {
      const minis = [{ text: 'Find the letter', done: false }];
      const store = new MemoryStore({ tasks: [makeTask({ id: 'seeded', miniTasks: minis }), makeTask({ id: 'replaced' })] });
      await store.saveTask(makeTask({ id: 'replaced', miniTasks: minis }));
      await store.saveTask(makeTask({ id: 'added', miniTasks: minis }));
      minis[0]!.done = true;
      for (const task of await store.loadTasks()) {
        assert.deepEqual(task.miniTasks, [{ text: 'Find the letter', done: false }], task.id);
        task.miniTasks[0]!.done = true;
      }
      for (const task of await store.loadTasks()) assert.equal(task.miniTasks[0]?.done, false, task.id);
    });

    it('copies the mini tasks of a task it has just created', async () => {
      const store = new MemoryStore();
      const created = await store.createTask({ title: 'Tax upload', miniTasks: ['Find the letter'] }, TODAY);
      created.miniTasks[0]!.done = true;
      assert.equal((await store.loadTasks())[0]?.miniTasks[0]?.done, false);
    });
  });

  describe('shelves', () => {
    const open = makeTask({ id: 'open' });
    const finished = makeTask({ id: 'finished', done: TODAY });
    const filed = makeTask({ id: 'filed', done: '2026-12-01' });

    it('starts every note on the tasks shelf, finished or not, except those seeded as archived', async () => {
      const store = new MemoryStore({ tasks: [open, finished, filed], archived: ['filed'] });
      assert.deepEqual(await store.loadShelves(), { tasks: ['open', 'finished'], archive: ['filed'] });
    });

    it('loads the tasks of both shelves', async () => {
      const store = new MemoryStore({ tasks: [open, finished, filed], archived: ['filed'] });
      assert.deepEqual(await store.loadTasks(), [open, finished, filed]);
    });

    it('is not changed by later changes to the seed', async () => {
      const archived = ['filed'];
      const store = new MemoryStore({ tasks: [open, filed], archived });
      archived.push('open');
      assert.deepEqual(await store.loadShelves(), { tasks: ['open'], archive: ['filed'] });
    });

    it('moves a note to the archive and back, leaving the task as it was', async () => {
      const store = new MemoryStore({ tasks: [open, finished] });
      assert.equal(await store.moveTask('finished', 'archive'), true);
      assert.deepEqual(await store.loadShelves(), { tasks: ['open'], archive: ['finished'] });
      assert.deepEqual(await store.loadTasks(), [open, finished]);

      assert.equal(await store.moveTask('finished', 'tasks'), true);
      assert.deepEqual(await store.loadShelves(), { tasks: ['open', 'finished'], archive: [] });
      assert.deepEqual(await store.loadTasks(), [open, finished]);
    });

    it('moves nothing, and says so, when there is no such task', async () => {
      const store = new MemoryStore({ tasks: [open] });
      assert.equal(await store.moveTask('missing', 'archive'), false);
      assert.equal(await store.moveTask('missing', 'tasks'), false);
      assert.deepEqual(await store.loadShelves(), { tasks: ['open'], archive: [] });
    });

    it('moves nothing, and says so, when the note is already on that shelf', async () => {
      const store = new MemoryStore({ tasks: [open, filed], archived: ['filed'] });
      assert.equal(await store.moveTask('open', 'tasks'), false);
      assert.equal(await store.moveTask('filed', 'archive'), false);
      assert.deepEqual(await store.loadShelves(), { tasks: ['open'], archive: ['filed'] });
    });

    it('puts a new task on the tasks shelf, created or saved', async () => {
      const store = new MemoryStore();
      const created = await store.createTask({ title: 'Call Sam' }, TODAY);
      await store.saveTask(makeTask({ id: 'saved', done: TODAY }));
      assert.deepEqual(await store.loadShelves(), { tasks: [created.id, 'saved'], archive: [] });
    });

    it('never moves a note by saving its task: finishing leaves it where it is, and so does reopening', async () => {
      const store = new MemoryStore({ tasks: [open, filed], archived: ['filed'] });
      await store.saveTask(finishTask(open, TODAY));
      await store.saveTask({ ...filed, done: null });
      assert.deepEqual(await store.loadShelves(), { tasks: ['open'], archive: ['filed'] });
    });

    it('does not reuse the id of an archived task for a new one', async () => {
      const store = new MemoryStore({ tasks: [makeTask({ id: 'Call Sam', done: TODAY })], archived: ['Call Sam'] });
      const created = await store.createTask({ title: 'Call Sam' }, TODAY);
      assert.equal(created.id, 'Call Sam 2');
      assert.deepEqual(await store.loadShelves(), { tasks: ['Call Sam 2'], archive: ['Call Sam'] });
    });

    it('has every note on its shelf once the planned moves are made', async () => {
      const reopened = makeTask({ id: 'reopened' });
      const store = new MemoryStore({ tasks: [open, finished, filed, reopened], archived: ['filed', 'reopened'] });
      const moves = planMoves(await store.loadTasks(), await store.loadShelves());
      assert.deepEqual(moves, { toArchive: ['finished'], toTasks: ['reopened'] });

      for (const id of moves.toArchive) assert.equal(await store.moveTask(id, 'archive'), true);
      for (const id of moves.toTasks) assert.equal(await store.moveTask(id, 'tasks'), true);
      assert.deepEqual(await store.loadShelves(), { tasks: ['open', 'reopened'], archive: ['finished', 'filed'] });
      assert.deepEqual(planMoves(await store.loadTasks(), await store.loadShelves()), { toArchive: [], toTasks: [] });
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
    const dentist: Appointment = { day: TODAY, time: '09:30', title: 'Dentist', minutes: 45 };
    const lunch: Appointment = { day: TODAY, time: '12:00', title: 'Lunch with Sam', minutes: null };
    const later: Appointment = { day: TOMORROW, time: '10:00', title: 'Bank', minutes: null };

    it('returns the appointments of the day asked for', async () => {
      const store = new MemoryStore({ appointments: [dentist, later, lunch] });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [dentist, lunch]);
      assert.deepEqual(await store.loadAppointments(TOMORROW, TOMORROW), [later]);
      assert.deepEqual(await store.loadAppointments('2026-12-17', '2026-12-17'), []);
    });

    it('returns those of a span of days, the first and the last included', async () => {
      const store = new MemoryStore({ appointments: [dentist, later, lunch] });
      assert.deepEqual(await store.loadAppointments(TODAY, TOMORROW), [dentist, later, lunch]);
      assert.deepEqual(await store.loadAppointments(TOMORROW, '2026-12-31'), [later]);
      assert.deepEqual(await store.loadAppointments(TOMORROW, TODAY), []);
    });

    it('hands out copies', async () => {
      const store = new MemoryStore({ appointments: [dentist] });
      const [loaded] = await store.loadAppointments(TODAY, TODAY);
      if (loaded !== undefined) loaded.title = 'Changed';
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [dentist]);
    });

    it('takes one out again, and only one of two that are the same', async () => {
      const store = new MemoryStore({ appointments: [dentist, lunch, dentist, later] });
      await store.removeAppointment(dentist);
      assert.deepEqual(await store.loadAppointments(TODAY, TOMORROW), [lunch, dentist, later]);
    });

    it('takes out one that was just added, whatever spaces were typed in its title', async () => {
      const store = new MemoryStore();
      await store.addAppointment({ ...dentist, title: 'Dentist,  upstairs' });
      await store.removeAppointment({ ...dentist, title: 'Dentist, upstairs' });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), []);
    });

    it('takes out nothing when it is not there', async () => {
      const store = new MemoryStore({ appointments: [dentist, lunch] });
      await store.removeAppointment({ ...dentist, minutes: null });
      await store.removeAppointment({ ...lunch, day: TOMORROW });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [dentist, lunch]);
    });
  });

  describe('blocks', () => {
    const tax: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'Tax upload' };
    const invoice: Block = { day: TODAY, time: '10:00', minutes: 25, taskId: 'Send the invoice' };
    const later: Block = { day: TOMORROW, time: '09:00', minutes: 60, taskId: 'Tax upload' };

    it('returns those of a span of days, the first and the last included', async () => {
      const store = new MemoryStore({ blocks: [invoice, tax, later] });
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [invoice, tax]);
      assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), [invoice, tax, later]);
      assert.deepEqual(await store.loadBlocks('2026-12-17', '2026-12-31'), []);
    });

    it('keeps what a change gives back as all the blocks of the day, and leaves the other days alone', async () => {
      const store = new MemoryStore({ blocks: [invoice, later] });
      assert.deepEqual(await store.changeBlocks(TODAY, TODAY, () => [tax]), [tax]);
      assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), [tax, later]);
      assert.deepEqual(await store.changeBlocks(TODAY, TODAY, () => []), []);
      assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), [later]);
    });

    it('returns a day’s blocks in order of time, as the note in the vault holds them', async () => {
      const store = new MemoryStore();
      assert.deepEqual(await store.changeBlocks(TODAY, TODAY, () => [tax, invoice]), [invoice, tax]);
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [invoice, tax]);
      assert.equal(store.plan, `- ${TODAY} 10:00-10:25 [[Send the invoice]]\n- ${TODAY} 14:00-14:45 [[Tax upload]]\n`);
    });

    it('hands a change the blocks as they are at that moment, not as they were when last loaded', async () => {
      const store = new MemoryStore({ blocks: [invoice, later] });
      await store.loadBlocks(TODAY, TODAY);
      store.plan += `- ${TODAY} 18:00-19:00 Gym\n`;
      const gym: Block = { day: TODAY, time: '18:00', minutes: 60, taskId: 'Gym' };
      const now = await store.changeBlocks(TODAY, TODAY, (blocks) => {
        assert.deepEqual(blocks, [invoice, gym]);
        return [...blocks, tax];
      });
      assert.deepEqual(now, [invoice, tax, gym]);
    });

    it('forgets the plans of days gone by when a day is changed, and never today’s', async () => {
      for (const day of [TODAY, TOMORROW]) {
        const store = new MemoryStore({ blocks: [{ ...tax, day: '2026-12-14' }, invoice, later] });
        assert.equal((await store.loadBlocks('2026-12-14', TOMORROW)).length, 3);
        await store.changeBlocks(day, TODAY, (blocks) => blocks);
        assert.deepEqual(await store.loadBlocks('2026-12-14', TOMORROW), [invoice, later]);
      }
    });

    it('is left as it was by a change that fails', async () => {
      const store = new MemoryStore({ blocks: [invoice] });
      const failing = store.changeBlocks(TODAY, TODAY, () => {
        throw new Error('no');
      });
      await assert.rejects(failing);
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [invoice]);
    });

    it('hands out and keeps copies', async () => {
      const mine = { ...tax };
      const store = new MemoryStore({ blocks: [mine] });
      mine.time = '15:00';
      (await store.loadBlocks(TODAY, TODAY))[0]!.time = '16:00';
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [tax]);

      const given = [{ ...invoice }];
      (await store.changeBlocks(TODAY, TODAY, () => given))[0]!.time = '16:00';
      given[0]!.time = '15:00';
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [invoice]);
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

  describe('the note that says what is next', () => {
    it('is not there until it is first written', () => {
      const store = new MemoryStore();
      assert.equal(store.next, null);
      assert.equal(store.nextWrites, 0);
    });

    it('holds the text it was last given', async () => {
      const store = new MemoryStore();
      await store.saveNext('First\n');
      await store.saveNext('Second\n');
      assert.equal(store.next, 'Second\n');
      assert.equal(store.nextWrites, 2);
    });

    it('writes nothing when the note already says this', async () => {
      const store = new MemoryStore();
      await store.saveNext('First\n');
      await store.saveNext('First\n');
      assert.equal(store.nextWrites, 1);
    });

    it('counts a text that comes back after another as a change', async () => {
      const store = new MemoryStore();
      await store.saveNext('First\n');
      await store.saveNext('Second\n');
      await store.saveNext('First\n');
      assert.equal(store.next, 'First\n');
      assert.equal(store.nextWrites, 3);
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

    it('has no month notes and nothing in the trash until something is logged or merged', () => {
      const store = new MemoryStore({ dailyLogs: { '2026-12-14': '- 10:42 started\n' } });
      assert.deepEqual([...store.logNotes], []);
      assert.deepEqual(store.trashed, []);
    });
  });

  describe('daily logs from before the log was kept by month', () => {
    const dailyLogs = {
      '2026-12-14': '- 10:42 started\n- 10:47 finished\n',
      '2026-11-30': '- 08:15 opened\n',
      '2026-12-02': '# A hard day\n\n- 16:00 started\n',
    };

    it('has none unless seeded', async () => {
      assert.deepEqual(await new MemoryStore().loadDailyLogs(), []);
    });

    it('lists the days that still have a note of their own, oldest first', async () => {
      assert.deepEqual(await new MemoryStore({ dailyLogs }).loadDailyLogs(), ['2026-11-30', '2026-12-02', '2026-12-14']);
    });

    it('carries a day into its month’s note and puts the day’s note in the trash', async () => {
      const store = new MemoryStore({ dailyLogs });
      assert.equal(await store.mergeDailyLog('2026-12-14'), true);
      assert.deepEqual([...store.logNotes], [['2026-12', '## 2026-12-14\n\n- 10:42 started\n- 10:47 finished\n']]);
      assert.deepEqual(store.trashed, ['2026-12-14']);
      assert.deepEqual(await store.loadDailyLogs(), ['2026-11-30', '2026-12-02']);
    });

    it('carries every day to its own month, in date order whatever order they are merged in', async () => {
      const store = new MemoryStore({ dailyLogs });
      for (const day of ['2026-12-14', '2026-11-30', '2026-12-02']) assert.equal(await store.mergeDailyLog(day), true);
      assert.equal(store.logNotes.get('2026-11'), '## 2026-11-30\n\n- 08:15 opened\n');
      assert.equal(
        store.logNotes.get('2026-12'),
        '## 2026-12-02\n\n- A hard day\n- 16:00 started\n\n## 2026-12-14\n\n- 10:42 started\n- 10:47 finished\n',
      );
      assert.deepEqual(store.trashed, ['2026-12-14', '2026-11-30', '2026-12-02']);
      assert.deepEqual(await store.loadDailyLogs(), []);
    });

    it('puts a day’s old lines above what has been logged for that day since, so the day reads in time order', async () => {
      const store = new MemoryStore({ dailyLogs: { [TODAY]: '- 08:00 opened\n- 08:05 started\n' } });
      await store.appendLog(TODAY, '09:30 started');
      assert.equal(await store.mergeDailyLog(TODAY), true);
      await store.appendLog(TODAY, '09:35 finished');
      assert.equal(store.logNotes.get('2026-12'), `## ${TODAY}\n\n- 08:00 opened\n- 08:05 started\n- 09:30 started\n- 09:35 finished\n`);
    });

    it('does nothing, and says so, for a day that has no note of its own', async () => {
      const store = new MemoryStore({ dailyLogs });
      assert.equal(await store.mergeDailyLog('2026-12-13'), false);
      assert.deepEqual([...store.logNotes], []);
      assert.deepEqual(store.trashed, []);
    });

    it('does not merge the same day twice', async () => {
      const store = new MemoryStore({ dailyLogs });
      assert.equal(await store.mergeDailyLog('2026-12-14'), true);
      const merged = store.logNotes.get('2026-12');
      assert.equal(await store.mergeDailyLog('2026-12-14'), false);
      assert.equal(store.logNotes.get('2026-12'), merged);
      assert.deepEqual(store.trashed, ['2026-12-14']);
    });

    it('leaves the record of logged lines to what was logged here', async () => {
      const store = new MemoryStore({ dailyLogs });
      await store.mergeDailyLog('2026-12-14');
      assert.deepEqual(store.log, []);
    });

    it('is not changed by later changes to the seed', async () => {
      const seeded: Record<string, string> = { '2026-12-14': '- 10:42 started\n' };
      const store = new MemoryStore({ dailyLogs: seeded });
      seeded['2026-12-13'] = '- added later\n';
      assert.deepEqual(await store.loadDailyLogs(), ['2026-12-14']);
    });
  });
});
