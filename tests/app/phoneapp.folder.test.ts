import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PretendPhone } from '../../src/app/pretendphone.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { newNote } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';
import { settle } from '../ui/sessions.ts';
import { makeApp, openApp, outOfReach } from './apps.ts';

const TAX = { 'tasks/Tax.md': newNote(makeTask({ id: 'Tax', title: 'Tax' })) };
const PLANNED = { ...TAX, 'plan.md': `- ${TODAY} 14:00-14:45 [[Tax]]\n` };

describe('another folder', () => {
  const vault = () => ({ name: 'Focus', files: new MemoryFiles({ 'tasks/Rent.md': '' }) });

  it('opens the planner afresh with what is there, and nothing of the old one is left with the phone', async () => {
    const { app, phone, state } = await openApp({ notes: PLANNED });
    app.session.start();
    app.session.setMode('full');
    await settle();
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    await settle();
    assert.deepEqual([app.phoneSays.home, state().mode, app.session.card?.task.id], [{ kind: 'picked', name: 'Focus' }, 'calm', 'Rent']);
    assert.deepEqual([phone.timer, phone.pings.map(({ title }) => title), phone.widget[0]?.title], [null, ['Hard stop'], 'Rent']);
  });

  it('takes back what was set for the old one also when its own notes cannot be read', async () => {
    const { app, phone, state } = await openApp({ notes: PLANNED });
    const folder = vault();
    outOfReach(folder);
    phone.folderToPick = folder;
    await app.changeFolder('folder.pick');
    await settle();
    assert.deepEqual([phone.pings, phone.widget, state().tasks], [[], [], []]);
  });

  it('has the note for Obsidian’s widget, which nobody would read in the app’s own', async () => {
    const { app, phone } = await openApp({ notes: TAX });
    assert.equal(phone.files.texts.has('next.md'), false);
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    await settle();
    assert.match(phone.files.texts.get('next.md') ?? '', /^Rent\n.*\(obsidian:\/\/focus\)\n$/s);
  });

  it('stays the one in use when the phone takes its time to say what it allows', async () => {
    let answer = () => {};
    const slow = (phone: PretendPhone) =>
      (phone.before = (name) => (name === 'pings.allowed' ? new Promise<void>((done) => (answer = done)) : undefined));
    const { app, phone } = await openApp({ notes: TAX, prepare: slow });
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    answer();
    await settle();
    assert.equal(app.phoneSays.home.kind, 'picked');
  });

  it('is left for the app’s own again', async () => {
    const { app, phone } = await openApp({ notes: TAX });
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    await app.changeFolder('folder.useOwn');
    assert.deepEqual([app.phoneSays.home.kind, app.session.card?.task.id], ['own', 'Tax']);
  });

  it('can be undone, which leads back to the tasks that were on the screen', async () => {
    const { app, phone, state } = await openApp({ notes: TAX });
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    assert.equal(state().undoLine, 'Focus now uses the folder “Focus”');
    await app.session.undo();
    assert.deepEqual([app.phoneSays.home.kind, app.session.card?.task.id], ['own', 'Tax']);
  });

  it('can be undone until a sheet is opened there, because what is typed in it would go into the old one', async () => {
    const { app, phone, state } = await openApp({ notes: TAX });
    phone.folderToPick = vault();
    await app.changeFolder('folder.pick');
    await app.session.openAbout('edit', 'Rent');
    assert.equal(state().undoLine, null);
  });

  it('has its own question about the tidy', async () => {
    const { app, phone, state } = await openApp({ settings: { tidy: { answer: 'yes', version: '1.0.0' } } });
    const done = newNote(makeTask({ id: 'Old', title: 'Old', done: '2026-12-01' }));
    phone.folderToPick = { name: 'Focus', files: new MemoryFiles({ 'tasks/Old.md': done }) };
    await app.changeFolder('folder.pick');
    assert.deepEqual([state().tidyOffer?.finished, [...phone.files.texts.keys()].includes('tasks/Old.md')], [1, true]);
  });

  it('is not gone to when the person changed their mind', async () => {
    const { app } = await openApp({ notes: TAX });
    const { session } = app;
    await app.changeFolder('folder.pick');
    assert.equal(app.session, session);
  });
});

describe('a folder that cannot be looked into', () => {
  it('is said to be out of reach, and no longer once another one is picked', async () => {
    const { app, phone, news } = await makeApp({ prepare: outOfReach });
    assert.equal(app.isOutOfReach, false);
    await news.begin();
    assert.equal(app.isOutOfReach, true);
    phone.folderToPick = { name: 'Focus', files: new MemoryFiles() };
    phone.before = (name) => (name.startsWith('files.') ? new Promise(() => {}) : undefined);
    void app.changeFolder('folder.pick');
    await settle();
    assert.equal(app.isOutOfReach, false);
  });

  it('leaves the planner on the screen when it was read before', async () => {
    const { app, phone } = await openApp({ notes: TAX });
    outOfReach(phone);
    await app.open();
    assert.deepEqual([app.session.card?.task.id, app.isOutOfReach], ['Tax', false]);
  });
});
