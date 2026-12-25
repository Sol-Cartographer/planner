import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { backupIn, backupText, bringBack, notesIn } from '../../src/store/backup.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { TODAY } from '../helpers.ts';

const PLANNER = {
  'tasks/Pay the rent.md': 'rent',
  'tasks/Home/Fix the tap.md': 'tap',
  'archive/Call mum.md': 'mum',
  'log/2026-12.md': 'log',
  'island.md': 'island',
  'plan.md': 'plan',
};

function copyOf(notes: Record<string, unknown>): string {
  return JSON.stringify({ focus: 1, made: TODAY, notes });
}

describe('a copy of the planner', () => {
  it('holds every note of it, word for word, and the day it was made', async () => {
    const text = backupText(await notesIn(new MemoryFiles(PLANNER)), TODAY);
    assert.deepEqual(backupIn(text), { made: TODAY, notes: PLANNER });
  });

  it('leaves out a running timer, the note for the widget, and what is not a note of the planner', async () => {
    const files = new MemoryFiles({ ...PLANNER, 'timer.md': 't', 'next.md': 'n', 'Ideas.md': 'i', 'tasks/photo.png': 'p' });
    assert.deepEqual(await notesIn(files), PLANNER);
  });

  it('is not made at all when a note cannot be read', async () => {
    const files = new MemoryFiles(PLANNER);
    files.before = (step, path) => {
      if (step === 'read' && path === 'island.md') throw new Error('not downloaded');
    };
    await assert.rejects(notesIn(files), /not downloaded/);
  });
});

describe('backupIn', () => {
  it('refuses a text that is no copy of a planner', () => {
    const wrongFormat = `{"focus":2,"made":"${TODAY}","notes":{"island.md":""}}`;
    const withoutDay = '{"focus":1,"notes":{"island.md":""}}';
    for (const text of ['', 'hello', 'null', '7', '[]', '{}', '{"focus":1}', wrongFormat, withoutDay, copyOf({})]) {
      assert.equal(backupIn(text), null, text);
    }
  });

  it('refuses a copy that would write anywhere but in the planner’s own notes', () => {
    const paths = [
      '../island.md',
      '/tasks/a.md',
      'tasks/../../a.md',
      'tasks/.hidden.md',
      'tasks/.git/a.md',
      'tasks//a.md',
      'tasks\\a.md',
      'tasks/..\\a.md',
      'tasks/a.js',
      'tasks',
      'Ideas.md',
      'other/a.md',
    ];
    for (const path of paths) assert.equal(backupIn(copyOf({ 'island.md': '', [path]: '' })), null, path);
  });

  it('refuses a note that is not a text', () => {
    assert.equal(backupIn(copyOf({ 'island.md': 7 })), null);
  });
});

describe('bringBack', () => {
  it('makes the planner what the copy says', async () => {
    const files = new MemoryFiles({ ...PLANNER, 'island.md': 'newer', 'tasks/New.md': 'new' });
    await bringBack(files, PLANNER);
    assert.deepEqual(Object.fromEntries(files.texts), PLANNER);
  });

  it('puts what it replaces and what it takes away in the trash, and nothing else', async () => {
    const files = new MemoryFiles({ ...PLANNER, 'island.md': 'newer', 'tasks/New.md': 'new' });
    await bringBack(files, PLANNER);
    assert.deepEqual(files.trashed, [{ path: 'tasks/New.md', text: 'new' }, { path: 'island.md', text: 'newer' }]);
  });

  it('gives back what was there, so that it can be undone', async () => {
    const now = { 'tasks/New.md': 'new', 'island.md': 'newer' };
    const files = new MemoryFiles(now);
    const before = await bringBack(files, PLANNER);
    await bringBack(files, before);
    assert.deepEqual(Object.fromEntries(files.texts), now);
  });

  it('changes nothing when what is there cannot be read', async () => {
    const files = new MemoryFiles({ 'tasks/New.md': 'new' });
    files.before = (step) => {
      if (step === 'read') throw new Error('not downloaded');
    };
    await assert.rejects(bringBack(files, PLANNER), /not downloaded/);
    assert.deepEqual(Object.fromEntries(files.texts), { 'tasks/New.md': 'new' });
  });

  it('can be done again when it stopped half-way', async () => {
    const files = new MemoryFiles({ 'tasks/New.md': 'new' });
    files.before = (step, path) => {
      if (step === 'write' && path === 'island.md') throw new Error('full');
    };
    await assert.rejects(bringBack(files, PLANNER), /full/);
    files.before = () => {};
    await bringBack(files, PLANNER);
    assert.deepEqual(Object.fromEntries(files.texts), PLANNER);
  });
});
