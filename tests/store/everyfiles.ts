import assert from 'node:assert/strict';
import { it } from 'node:test';

import type { Files } from '../../src/store/files.ts';

/** What `Files` promises, whatever holds them. `makeFiles` gives files with these texts in them. */
export function testEveryFiles(makeFiles: (texts?: Record<string, string>) => Files): void {
  it('lists the notes of a folder, however far in, in order of name', async () => {
    const files = makeFiles({ 'tasks/b.md': '', 'tasks/a.md': '', 'tasks/In/c.md': '', 'tasks/d.png': '', 'tasks2/e.md': '', 'f.md': '' });
    assert.deepEqual(await files.list('tasks'), ['tasks/In/c.md', 'tasks/a.md', 'tasks/b.md']);
    assert.deepEqual(await files.list('archive'), []);
  });

  it('reads a file, and null when there is none', async () => {
    const files = makeFiles({ 'a.md': 'A' });
    assert.equal(await files.read('a.md'), 'A');
    assert.equal(await files.read('b.md'), null);
  });

  it('changes a file, makes one with its folders, and gives back what it holds now', async () => {
    const files = makeFiles({ 'a.md': 'A' });
    assert.equal(await files.change('a.md', (text) => `${text}!`), 'A!');
    assert.equal(await files.change('log/In/b.md', (text) => `${text}!`), 'null!');
    assert.deepEqual([await files.read('a.md'), await files.read('log/In/b.md')], ['A!', 'null!']);
  });

  it('leaves a file alone, or not there, when the change gives null', async () => {
    const files = makeFiles({ 'a.md': 'A' });
    assert.equal(await files.change('a.md', () => null), 'A');
    assert.equal(await files.change('b.md', () => null), null);
    assert.equal(await files.read('b.md'), null);
  });

  it('leaves a file as it was when the change fails, and can go on after that', async () => {
    const files = makeFiles({ 'a.md': 'A' });
    const failing = files.change('a.md', () => {
      throw new Error('no');
    });
    await assert.rejects(failing, /no/);
    assert.equal(await files.change('a.md', (text) => `${text}!`), 'A!');
  });

  it('makes changes at once one after the other, to a file that is not there yet too', async () => {
    const files = makeFiles();
    const add = (words: string) => files.change('tasks/a.md', (text) => (text ?? '') + words);
    await Promise.all([add('1'), add('2'), add('3')]);
    assert.equal(await files.read('tasks/a.md'), '123');
  });

  it('moves a file, and never onto another', async () => {
    const files = makeFiles({ 'tasks/a.md': 'A', 'tasks/b.md': 'B' });
    assert.equal(await files.move('tasks/a.md', 'tasks/b.md'), false);
    assert.equal(await files.move('tasks/c.md', 'archive/c.md'), false);
    assert.equal(await files.move('tasks/a.md', 'archive/a.md'), true);
    assert.deepEqual([await files.list('tasks'), await files.read('tasks/b.md'), await files.read('archive/a.md')], [['tasks/b.md'], 'B', 'A']);
  });

  it('trashes and removes a file, and does nothing when there is none', async () => {
    const files = makeFiles({ 'a.md': 'A', 'b.md': 'B' });
    assert.deepEqual([await files.trash('a.md'), await files.trash('a.md')], [true, false]);
    await files.remove('b.md');
    await files.remove('b.md');
    assert.deepEqual([await files.read('a.md'), await files.read('b.md')], [null, null]);
  });
}
