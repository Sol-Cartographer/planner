import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { filesFor, noteStore } from './notefiles.ts';

const dentist = { day: TODAY, time: '09:30', title: 'Dentist', minutes: 45 };
const tax = { day: TODAY, time: '14:00', minutes: 45, taskId: 'Tax upload' };
const timer = newSavedTimer('Pay', 'start', new Date('2026-12-15T12:00:00Z'), 300, null);

function storeOver(texts: Record<string, string> = {}) {
  const files = new MemoryFiles(texts);
  return { files, store: noteStore(files) };
}

describe('the notes besides tasks', () => {
  it('begin as plain notes that say what they are for', async () => {
    const { files, store } = storeOver();
    await store.changeProgress((progress) => ({ ...progress, timber: 1 }));
    await store.saveTimer(timer);
    await store.changeBlocks(TODAY, TODAY, () => [tax]);
    await store.addAppointment(dentist);
    await store.addToTray('milk');
    await store.appendLog(TODAY, '09:01 opened');

    assert.equal(files.texts.get('tray.md'), '- milk\n');
    assert.equal(
      files.texts.get('island.md'),
      '---\ntimber: 1\nstone: 0\nlast-opened:\nenergy: normal\nenergy-day:\ncomeback-paid: true\nkeep-going: 10\nkeep-going-in-a-row: 0\n---\n\nFocus keeps the island here. Timber comes from starting and finishing; stone from facing something you dreaded. Nothing is ever taken away.\n',
    );
    assert.match(files.texts.get('timer.md')!, /^---\nsession: .+\ntask: Pay\nstep:\nkind: start\nstarted: 2026-12-15T12:00:00\.000Z\n[^]+\nreward-reason:\n---\n\nFocus keeps the running timer here/);
    assert.match(files.texts.get('plan.md')!, /^Focus keeps the time set aside for tasks here, .+\n\n- 2026-12-15 14:00-14:45 \[\[Tax upload\]\]\n$/);
    assert.equal(files.texts.get('appointments.md'), `- ${TODAY} 09:30-10:15 Dentist\n`);
    assert.equal(files.texts.get('log/2026-12.md'), `## ${TODAY}\n\n- 09:01 opened\n`);
  });

  it('are two files where a shortcut has to find what rings, and leaves what it has set', async () => {
    const { files, store } = storeOver({ 'rings-set.json': 'the receipt' });
    await store.changeRings(() => 'the list');
    assert.deepEqual([files.texts.get('rings.json'), await store.loadRings()], ['the list', { list: 'the list', receipt: 'the receipt' }]);
  });

  it('still say what they are for once the last block is taken out of the plan', async () => {
    const { files, store } = storeOver();
    await store.changeBlocks(TODAY, TODAY, () => [tax]);
    await store.changeBlocks(TODAY, TODAY, () => []);
    assert.match(files.texts.get('plan.md')!, /^Focus keeps the time set aside for tasks here, .+\n\n$/);
  });

  it('keep what the person wrote in them', async () => {
    const theirs = { 'tray.md': '# Tray\n\n* milk\n* bread', 'appointments.md': '# Mine\nBring cake.\n', 'plan.md': 'My week\n', 'log/2026-12.md': 'A hard month.\n' };
    const { files, store } = storeOver(theirs);
    await store.takeFromTray('milk', [], TODAY);
    await store.addAppointment(dentist);
    await store.changeBlocks(TODAY, TODAY, () => [tax]);
    await store.appendLog(TODAY, '09:01 opened');
    assert.deepEqual(Object.fromEntries(files.texts), {
      'tray.md': '# Tray\n\n* bread',
      'appointments.md': `# Mine\nBring cake.\n- ${TODAY} 09:30-10:15 Dentist\n`,
      'plan.md': `My week\n- ${TODAY} 14:00-14:45 [[Tax upload]]\n`,
      'log/2026-12.md': `A hard month.\n\n## ${TODAY}\n\n- 09:01 opened\n`,
    });
  });

  it('keep the line breaks they have, also on the lines that are added', async () => {
    const theirs = { 'tray.md': '- milk\r\n', 'appointments.md': 'Mine\r\n', 'plan.md': 'My week\r\n', 'log/2026-12.md': 'A hard month.\r\n' };
    const { files, store } = storeOver(theirs);
    await store.takeFromTray('milk', [], TODAY);
    await store.addAppointment(dentist);
    await store.changeBlocks(TODAY, TODAY, () => [tax]);
    await store.appendLog(TODAY, '09:01 opened');
    assert.deepEqual(Object.fromEntries(files.texts), {
      'tray.md': '',
      'appointments.md': `Mine\r\n- ${TODAY} 09:30-10:15 Dentist\r\n`,
      'plan.md': `My week\r\n- ${TODAY} 14:00-14:45 [[Tax upload]]\r\n`,
      'log/2026-12.md': `A hard month.\r\n\r\n## ${TODAY}\r\n\r\n- 09:01 opened\r\n`,
    });
  });

  it('have only the properties changed that say something else now', async () => {
    const island = '---\n# mine\nstone:   2\ntimber: 6 # logs\nenergy: heroic\nknown-later: 3\n---\nMy island.\n';
    const { files, store } = storeOver({ 'island.md': island });
    const now = await store.changeProgress((progress) => ({ ...progress, timber: progress.timber + 1 }));
    assert.deepEqual([now.timber, now.stone, now.energy], [7, 2, 'normal']);
    assert.equal(files.texts.get('island.md'), island.replace('6 # logs', '7 # logs'));
  });

  it('lose the timer note outright when the timer is taken, not to the trash', async () => {
    const { files, store } = storeOver();
    await store.saveTimer(timer);
    await store.takeTimer(timer.session);
    assert.equal(files.texts.size, 0);
    assert.deepEqual(files.trashed, []);
  });
});

it('the note of a new task has the words it was made of below its properties, where they are not taken for anything else', async () => {
  const { files, store } = storeOver();
  await store.createTask({ title: 'Call mum', body: 'mum, 555 0134' }, TODAY);
  assert.match(files.texts.get('tasks/Call mum.md') ?? '', /\n---\n\nmum, 555 0134\n$/);
  assert.deepEqual((await store.loadTasks()).map(({ pickUp, miniTasks }) => ({ pickUp, miniTasks })), [{ pickUp: '', miniTasks: [] }]);
});

describe('writing nothing', () => {
  it('is all a change does that changes nothing', async () => {
    const files = filesFor({ tasks: [makeTask({ id: 'Pay' })], tray: ['milk'], appointments: [dentist], blocks: [tax], progress: await storeOver().store.loadProgress() });
    files.texts.set('next.md', 'Pay the rent.\n');
    const written: string[] = [];
    files.before = (step, path) => {
      if (step === 'write') written.push(path);
    };
    const store = noteStore(files);
    await store.changeTask('Pay', (task) => ({ ...task }));
    await store.takeFromTray('bread', [], TODAY);
    await store.removeAppointment({ ...dentist, time: '10:00' });
    await store.changeBlocks(TODAY, TODAY, (blocks) => blocks);
    await store.changeProgress((progress) => ({ ...progress }));
    await store.saveNext('Pay the rent.\n');
    assert.deepEqual(written, []);
    await store.saveNext('Call mum.\n');
    assert.deepEqual(written, ['next.md']);
  });

  it('makes no note either', async () => {
    const { files, store } = storeOver();
    await store.changeTask('Pay', (task) => ({ ...task, urgency: 8 }));
    await store.takeFromTray('bread', [], TODAY);
    await store.removeAppointment(dentist);
    await store.changeBlocks(TODAY, TODAY, () => []);
    await store.changeProgress((progress) => progress);
    await store.takeTimer(timer.session);
    assert.equal(await store.mergeDailyLog('2026-12-14'), false);
    assert.deepEqual([...files.texts.keys()], []);
  });
});
