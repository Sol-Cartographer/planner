import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Draft } from '../../src/ui/draft.ts';

/** A draft, what the device keeps of it, and a save that ends when the test says so. */
function draftWith(kept = '') {
  const device = { kept };
  const draft = new Draft(kept, (words) => (device.kept = words));
  let end: (isSaved: boolean) => void = () => undefined;
  const save = () => new Promise<boolean>((resolve) => (end = resolve));
  return { draft, device, save, end: (isSaved: boolean) => end(isSaved) };
}

describe('a half typed thought', () => {
  it('begins with what the device kept', () => {
    assert.equal(draftWith('Call mu').draft.text, 'Call mu');
  });

  it('is on the device with every letter, until it is taken out again', () => {
    const { draft, device } = draftWith();
    draft.type('Call mu');
    assert.equal(device.kept, 'Call mu');
    draft.type('');
    assert.equal(device.kept, '');
  });

  it('is told to whoever follows it, from the first on', () => {
    const { draft } = draftWith('Call');
    const told: string[] = [];
    const stop = draft.follow((text) => told.push(text));
    draft.type('Call mum');
    stop();
    draft.type('');
    assert.deepEqual(told, ['Call', 'Call mum']);
  });
});

describe('a thought that is being saved', () => {
  it('leaves the field at once, and the device only when it is saved', async () => {
    const { draft, device, save, end } = draftWith('Call mum');
    const saving = draft.saveTyped(save);
    assert.deepEqual([draft.text, device.kept], ['', 'Call mum']);
    end(true);
    assert.equal(await saving, true);
    assert.deepEqual([draft.text, device.kept], ['', '']);
  });

  it('stays on the device beside what is typed meanwhile', async () => {
    const { draft, device, save, end } = draftWith('Call mum');
    const saving = draft.saveTyped(save);
    draft.type('Buy mi');
    assert.equal(device.kept, 'Call mum · Buy mi');
    end(true);
    await saving;
    assert.deepEqual([draft.text, device.kept], ['Buy mi', 'Buy mi']);
  });

  it('stands in the field again when it could not be saved, before what was typed since', async () => {
    const { draft, device, save, end } = draftWith('Call mum');
    const saving = draft.saveTyped(save);
    draft.type('Buy mi');
    end(false);
    assert.equal(await saving, false);
    assert.deepEqual([draft.text, device.kept], ['Call mum · Buy mi', 'Call mum · Buy mi']);
  });

  it('stands in the field again also when saving it throws', async () => {
    const { draft, device } = draftWith('Call mum');
    assert.equal(await draft.saveTyped(() => Promise.reject(new Error('The tab did not open.'))), false);
    assert.deepEqual([draft.text, device.kept], ['Call mum', 'Call mum']);
  });

  it('is on the device meanwhile when it came from elsewhere, and leaves the field alone', async () => {
    const { draft, device, save, end } = draftWith('Buy mi');
    const saving = draft.saveThought('Call mum', save);
    assert.deepEqual([draft.text, device.kept], ['Buy mi', 'Call mum · Buy mi']);
    end(true);
    await saving;
    assert.deepEqual([draft.text, device.kept], ['Buy mi', 'Buy mi']);
  });
});
