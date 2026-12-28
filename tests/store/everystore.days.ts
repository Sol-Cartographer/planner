import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import { DEFAULT_PROGRESS } from '../../src/core/types.ts';
import type { Appointment, Block } from '../../src/core/types.ts';
import type { MemorySeed } from '../../src/store/memory.ts';
import type { Store } from '../../src/store/store.ts';
import { TODAY } from '../helpers.ts';

const TOMORROW = '2026-12-16';

const fail = () => {
  throw new Error('no');
};

/** What every store promises about everything but tasks: the tray, the days, the island, the timer and the old logs. */
export function testDaysOfEveryStore(makeStore: (seed?: MemorySeed) => Store): void {
  it('starts empty', async () => {
    const store = makeStore();
    assert.deepEqual(await store.loadTasks(), []);
    assert.deepEqual(await store.loadTray(), []);
    assert.deepEqual(await store.loadAppointments(TODAY, TODAY), []);
    assert.deepEqual(await store.loadBlocks(TODAY, TODAY), []);
    assert.deepEqual(await store.loadProgress(), DEFAULT_PROGRESS);
    assert.equal(await store.loadTimer(), null);
    assert.deepEqual(await store.loadDailyLogs(), []);
  });

  describe('the tray', () => {
    it('gives the thoughts in the order they came', async () => {
      assert.deepEqual(await makeStore({ tray: ['first', 'second'] }).loadTray(), ['first', 'second']);
    });

    it('takes a thought in at the end', async () => {
      const store = makeStore({ tray: ['first'] });
      await store.addToTray('- [ ] second *one*');
      assert.deepEqual(await store.loadTray(), ['first', '- [ ] second *one*']);
    });

    it('lets one copy of a thought go, the oldest', async () => {
      const store = makeStore({ tray: ['milk', 'call Sam', 'milk'] });
      await store.takeFromTray('milk', [], TODAY);
      assert.deepEqual(await store.loadTray(), ['call Sam', 'milk']);
    });

    it('is left alone when the thought is not in it, or there is no tray', async () => {
      const store = makeStore({ tray: ['milk'] });
      await store.takeFromTray('bread', [], TODAY);
      assert.deepEqual(await store.loadTray(), ['milk']);
      await makeStore().takeFromTray('bread', [], TODAY);
    });

    it('gives a thought up for the tasks that are made of it', async () => {
      const store = makeStore({ tray: ['vet and gym', 'milk'] });
      const made = await store.takeFromTray('vet and gym', [{ title: 'Call the vet' }, { title: 'Renew the gym' }], TODAY);
      assert.deepEqual(made.map(({ title }) => title), ['Call the vet', 'Renew the gym']);
      assert.deepEqual(await store.loadTasks(), made);
      assert.deepEqual(await store.loadTray(), ['milk']);
    });

    it('has one task made of each copy of a thought, however many ask for it at once', async () => {
      const store = makeStore({ tray: ['milk', 'milk'] });
      const ask = () => store.takeFromTray('milk', [{ title: 'milk' }], TODAY);
      const made = await Promise.all([ask(), ask(), ask()]);
      assert.deepEqual(made.map((tasks) => tasks.map(({ id }) => id)), [['milk'], ['milk 2'], []]);
    });
  });

  describe('appointments', () => {
    const dentist: Appointment = { day: TODAY, time: '09:30', title: 'Dentist', minutes: 45 };
    const lunch: Appointment = { day: TODAY, time: '12:00', title: 'Lunch with Sam', minutes: null };
    const bank: Appointment = { day: TOMORROW, time: '10:00', title: 'Bank', minutes: null };

    it('are found by a span of days, the first and the last included', async () => {
      const store = makeStore({ appointments: [dentist, bank, lunch] });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [dentist, lunch]);
      assert.deepEqual(await store.loadAppointments(TODAY, TOMORROW), [dentist, bank, lunch]);
      assert.deepEqual(await store.loadAppointments(TOMORROW, TODAY), []);
    });

    it('can be added and taken out again, one of two that are the same', async () => {
      const store = makeStore({ appointments: [dentist] });
      await store.addAppointment(lunch);
      await store.addAppointment(dentist);
      await store.removeAppointment(dentist);
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [lunch, dentist]);
    });

    it('are the same when only the spaces in their titles differ', async () => {
      const store = makeStore();
      await store.addAppointment({ ...dentist, title: 'Dentist,  upstairs' });
      await store.removeAppointment({ ...dentist, title: 'Dentist, upstairs' });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), []);
    });

    it('stay when another one is to go', async () => {
      const store = makeStore({ appointments: [dentist, lunch] });
      await store.removeAppointment({ ...dentist, minutes: null });
      await store.removeAppointment({ ...lunch, day: TOMORROW });
      assert.deepEqual(await store.loadAppointments(TODAY, TODAY), [dentist, lunch]);
    });
  });

  describe('blocks', () => {
    const invoice: Block = { day: TODAY, time: '10:00', minutes: 25, taskId: 'Send the invoice' };
    const tax: Block = { day: TODAY, time: '14:00', minutes: 45, taskId: 'Tax upload' };
    const later: Block = { day: TOMORROW, time: '09:00', minutes: 60, taskId: 'Tax upload' };

    it('are what a change makes of those the day has, in order of time', async () => {
      const store = makeStore({ blocks: [tax, later] });
      const now = await store.changeBlocks(TODAY, TODAY, (blocks) => {
        assert.deepEqual(blocks, [tax]);
        return [...blocks, invoice];
      });
      assert.deepEqual(now, [invoice, tax]);
      assert.deepEqual(await store.loadBlocks(TODAY, TOMORROW), [invoice, tax, later]);
    });

    it('are forgotten for days gone by when a day is changed', async () => {
      const store = makeStore({ blocks: [{ ...tax, day: '2026-12-14' }, later] });
      await store.changeBlocks(TOMORROW, TODAY, (blocks) => blocks);
      assert.deepEqual(await store.loadBlocks('2026-12-14', TOMORROW), [later]);
    });

    it('stay as they were when a change fails', async () => {
      const store = makeStore({ blocks: [invoice] });
      await assert.rejects(store.changeBlocks(TODAY, TODAY, fail));
      assert.deepEqual(await store.loadBlocks(TODAY, TODAY), [invoice]);
    });
  });

  describe('the island', () => {
    const earned = { ...DEFAULT_PROGRESS, timber: 6, lastOpened: TODAY };

    it('is what a change makes of it as it is kept', async () => {
      const store = makeStore({ progress: earned });
      const now = await store.changeProgress((progress) => ({ ...progress, timber: progress.timber + 1 }));
      assert.deepEqual(now, { ...earned, timber: 7 });
      assert.deepEqual(await store.loadProgress(), now);
    });

    it('loses nothing when two rewards are paid at once', async () => {
      const store = makeStore();
      const pay = () => store.changeProgress((progress) => ({ ...progress, stone: progress.stone + 1 }));
      await Promise.all([pay(), pay()]);
      assert.equal((await store.loadProgress()).stone, 2);
    });

    it('is a copy, so that altering it alters nothing here, nor the shared default', async () => {
      const store = makeStore();
      (await store.loadProgress()).timber = 50;
      assert.equal((await store.loadProgress()).timber, 0);
    });
  });

  describe('the running timer', () => {
    const start = new Date(`${TODAY}T12:00:00`);
    const timer = newSavedTimer('Pay', 'start', start, 300, { timber: 1, stone: 0, reason: 'For starting' });
    const unpaid = newSavedTimer('Tax upload', 'keep-going', start, 1500, null);

    it('takes the place of the one before it', async () => {
      const store = makeStore({ timer });
      assert.deepEqual(await store.loadTimer(), timer);
      await store.saveTimer(unpaid);
      assert.deepEqual(await store.loadTimer(), unpaid);
    });

    it('is handed over once when it is taken, also to two that ask in the same moment', async () => {
      const store = makeStore({ timer });
      const take = () => store.takeTimer(timer.session);
      assert.deepEqual(await Promise.all([take(), take()]), [timer, null]);
      assert.equal(await store.loadTimer(), null);
    });

    it('stays when another one is to be taken', async () => {
      const store = makeStore({ timer });
      assert.equal(await store.takeTimer(unpaid.session), null);
      assert.deepEqual(await store.loadTimer(), timer);
    });
  });

  describe('what has to ring', () => {
    it('is what a change makes of it, and stays when that gives nothing', async () => {
      const store = makeStore();
      const was: Array<string | null> = [];
      for (const text of ['first', 'second', null]) {
        await store.changeRings((list) => {
          was.push(list);
          return text;
        });
      }
      assert.deepEqual(was, [null, 'first', 'second']);
      assert.deepEqual(await store.loadRings(), { list: 'second', receipt: null });
    });
  });

  describe('logs from before the log was kept by month', () => {
    const dailyLogs = { '2026-12-14': '- 10:42 started\n', '2026-11-30': '- 08:15 opened\n' };

    it('are listed oldest first, until each is joined to its month', async () => {
      const store = makeStore({ dailyLogs });
      assert.deepEqual(await store.loadDailyLogs(), ['2026-11-30', '2026-12-14']);
      assert.equal(await store.mergeDailyLog('2026-11-30'), true);
      assert.deepEqual(await store.loadDailyLogs(), ['2026-12-14']);
    });

    it('are not joined twice, nor when there is none for the day', async () => {
      const store = makeStore({ dailyLogs });
      await store.mergeDailyLog('2026-12-14');
      assert.equal(await store.mergeDailyLog('2026-12-14'), false);
      assert.equal(await store.mergeDailyLog('2026-12-13'), false);
    });
  });
}
