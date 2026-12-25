import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HalfWritten } from '../../src/store/halfwritten.ts';
import type { Writings } from '../../src/store/halfwritten.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { testEveryFiles } from './everyfiles.ts';

const NOTE = 'Focus/tasks/Tax.md';
const [BEFORE, AFTER] = ['Tax\nHer number is 030 5550199.\n', 'Tax return\nHer number is 030 5550199.\n'];

/** What the device keeps, as one text. With so much `room` a longer one does not fit, and what was there stays. */
function deviceWith(kept: Writings | null = null, room = Infinity) {
  const device = { kept: kept && JSON.stringify(kept) };
  const keep = (writings: Writings | null) => {
    const text = writings && JSON.stringify(writings);
    if ((text ?? '').length <= room) device.kept = text;
  };
  return { device, paths: () => Object.keys(JSON.parse(device.kept ?? '{}')), start: () => new HalfWritten(device.kept && JSON.parse(device.kept), keep) };
}

const inFocus = (path: string) => `Focus/${path}`;

/** Changes that are written only when the test says so. */
function slowFiles() {
  const ends: Array<() => void> = [];
  const files = new MemoryFiles();
  files.change = async (_, change) => {
    const text = change('');
    await new Promise<void>((resolve) => ends.push(resolve));
    return text;
  };
  return { files, end: (which: number) => ends[which]?.() };
}

describe('files with a copy kept of what is being written', () => {
  testEveryFiles((texts) => deviceWith().start().guarded(new MemoryFiles(texts), inFocus));

  it('have it on the device from right before the writing until it is done', async () => {
    const { device, start } = deviceWith();
    const files = new MemoryFiles({ 'tasks/Tax.md': BEFORE });
    let meanwhile: string | null = null;
    files.before = (step) => {
      if (step === 'write') meanwhile = device.kept;
    };
    await start().guarded(files, inFocus).change('tasks/Tax.md', () => AFTER);
    assert.deepEqual(JSON.parse(meanwhile ?? '{}'), { [NOTE]: { before: BEFORE, after: AFTER } });
    assert.equal(device.kept, null);
  });

  it('have none of a change that writes nothing, which is how a note is read again', async () => {
    let asked = 0;
    const halfWritten = new HalfWritten(null, () => (asked += 1));
    await halfWritten.guarded(new MemoryFiles({ 'a.md': 'A' }), inFocus).change('a.md', (text) => text);
    assert.equal(asked, 0);
  });

  it('have none any more of a change that failed, because the person is told of that', async () => {
    const { device, start } = deviceWith();
    const files = new MemoryFiles({ 'tasks/Tax.md': BEFORE });
    files.before = (step) => {
      if (step === 'write') throw new Error('The file is locked.');
    };
    await assert.rejects(start().guarded(files, inFocus).change('tasks/Tax.md', () => AFTER), /locked/);
    assert.equal(device.kept, null);
  });

  it('have one of each that is under way, and of the last change of the same file', async () => {
    const { start, paths } = deviceWith();
    const { files, end } = slowFiles();
    const guarded = start().guarded(files, inFocus);
    const changes = ['a.md', 'b.md', 'b.md'].map((path, which) => guarded.change(path, () => `${which}`));
    assert.deepEqual(paths(), ['Focus/a.md', 'Focus/b.md']);
    end(0);
    end(1);
    await Promise.all(changes.slice(0, 2));
    assert.deepEqual(paths(), ['Focus/b.md']);
    end(2);
    await changes[2];
    assert.deepEqual(paths(), []);
  });

  it('are written all the same when the device refuses to keep anything', async () => {
    const refusing = new HalfWritten(null, () => {
      throw new Error('There is no room left.');
    });
    assert.equal(await refusing.guarded(new MemoryFiles(), inFocus).change('a.md', () => 'A'), 'A');
  });

  it('leave nothing old on a device that has no room for a long one', async () => {
    const { device, start } = deviceWith(null, 200);
    const { files } = slowFiles();
    const guarded = start().guarded(files, inFocus);
    void guarded.change('short.md', () => 'A');
    assert.notEqual(device.kept, null);
    void guarded.change('long.md', () => 'A'.repeat(200));
    assert.equal(device.kept, null);
  });
});

describe('a file whose writing was cut off', () => {
  const found: [string, string, string][] = [
    ['is written when it was left empty', '', AFTER],
    ['is written when it was left with a part of it', AFTER.slice(0, 20), AFTER],
    ['is written when it still says what it said before', BEFORE, AFTER],
    ['is left as it is when it was written to the end', AFTER, AFTER],
    ['is left as it is when something else was written there since', 'Tax\nCall the office.\n', 'Tax\nCall the office.\n'],
  ];
  for (const [what, text, expected] of found) {
    it(`${what}, and then the device forgets it`, async () => {
      const { device, start } = deviceWith({ [NOTE]: { before: BEFORE, after: AFTER } });
      const files = new MemoryFiles({ [NOTE]: text });
      await start().finish(files);
      assert.deepEqual([files.texts.get(NOTE), device.kept], [expected, null]);
    });
  }

  it('is not made again when it is gone', async () => {
    const { device, start } = deviceWith({ [NOTE]: { before: BEFORE, after: AFTER }, 'Focus/new.md': { before: null, after: 'A' } });
    const files = new MemoryFiles();
    await start().finish(files);
    assert.deepEqual([files.texts.size, device.kept], [0, null]);
  });

  it('is tried again at the next start when it cannot be written, and does not hold up the others', async () => {
    const { paths, start } = deviceWith({ [NOTE]: { before: BEFORE, after: AFTER }, 'Focus/a.md': { before: '', after: 'A' } });
    const files = new MemoryFiles({ [NOTE]: '', 'Focus/a.md': '' });
    files.before = (_, path) => {
      if (path === NOTE) throw new Error('The file is locked.');
    };
    await start().finish(files);
    assert.deepEqual([files.texts.get('Focus/a.md'), paths()], ['A', [NOTE]]);
    files.before = () => undefined;
    await start().finish(files);
    assert.deepEqual([files.texts.get(NOTE), paths()], [AFTER, []]);
  });
});
