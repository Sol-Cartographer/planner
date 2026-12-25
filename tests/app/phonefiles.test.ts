import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PhoneFiles } from '../../src/app/phonefiles.ts';
import { PretendPhone } from '../../src/app/pretendphone.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { testEveryFiles } from '../store/everyfiles.ts';

function filesOnPhone(texts: Record<string, string> = {}): { files: PhoneFiles; onPhone: MemoryFiles } {
  const onPhone = new MemoryFiles(texts);
  return { files: new PhoneFiles(new PretendPhone(onPhone)), onPhone };
}

describe('files on a phone', () => {
  testEveryFiles((texts) => filesOnPhone(texts).files);

  it('keep what was written into a file between reading and writing it', async () => {
    const { files, onPhone } = filesOnPhone({ 'tray.md': 'one\n' });
    let edits = 0;
    onPhone.before = (step) => {
      if (step === 'change' && edits < 2) onPhone.texts.set('tray.md', `${onPhone.texts.get('tray.md')}edit ${(edits += 1)}\n`);
    };
    await files.change('tray.md', (text) => `${text}two\n`);
    assert.equal(onPhone.texts.get('tray.md'), 'one\nedit 1\nedit 2\ntwo\n');
  });

  it('are not made again when they went away meanwhile, unless the change wants that', async () => {
    const { files, onPhone } = filesOnPhone({ 'tasks/a.md': 'A' });
    onPhone.before = (step) => {
      if (step === 'change') onPhone.texts.delete('tasks/a.md');
    };
    assert.equal(await files.change('tasks/a.md', (text) => (text === null ? null : `${text}!`)), null);
    assert.equal(onPhone.texts.size, 0);
  });
});
