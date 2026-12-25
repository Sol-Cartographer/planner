import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { testEveryFiles } from './everyfiles.ts';

describe('MemoryFiles', () => {
  testEveryFiles((texts) => new MemoryFiles(texts));

  it('keeps what went to the trash, and not what was removed', async () => {
    const files = new MemoryFiles({ 'a.md': 'A', 'b.md': 'B' });
    await files.trash('a.md');
    await files.remove('b.md');
    assert.deepEqual(files.trashed, [{ path: 'a.md', text: 'A' }]);
  });

  it('tells before every step, and before a write only when the text is another', async () => {
    const files = new MemoryFiles({ 'a.md': 'A' });
    const steps: string[] = [];
    files.before = (step, path) => steps.push(`${step} ${path}`);
    await files.list('tasks');
    await files.change('a.md', (text) => text);
    await files.change('a.md', () => 'B');
    assert.deepEqual(steps, ['list tasks', 'change a.md', 'change a.md', 'write a.md']);
  });

  it('fails a write after the new text is known, and keeps the old', async () => {
    const files = new MemoryFiles({ 'a.md': 'A' });
    files.before = (step) => {
      if (step === 'write') throw new Error('full');
    };
    await assert.rejects(files.change('a.md', () => 'B'), /full/);
    assert.equal(files.texts.get('a.md'), 'A');
  });
});
