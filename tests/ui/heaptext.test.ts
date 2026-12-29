import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Draft } from '../../src/ui/draft.ts';
import { HeapText } from '../../src/ui/heaptext.ts';

const WHOLE = 'call mum\n\npay rent\nso tired';
const MUM = { from: ['call mum'] };
const RENT = { from: ['pay rent'] };

function heapOf(text: string) {
  const field = new Draft(text, () => undefined);
  return { field, heap: new HeapText(field) };
}

describe('the text of a heap', () => {
  it('keeps what no task was made of', () => {
    const { field, heap } = heapOf(WHOLE);
    heap.takeOut(MUM);
    heap.takeOut(RENT);
    assert.equal(field.text, 'so tired');
  });

  it('is letter by letter what it was once every task is put back', () => {
    const { field, heap } = heapOf(WHOLE);
    heap.takeOut(MUM);
    heap.takeOut(RENT);
    heap.putBack(MUM);
    heap.putBack(RENT);
    assert.equal(field.text, WHOLE);
  });

  it('loses the words of two tasks that share some, whichever is taken out first', () => {
    const { field, heap } = heapOf('call mum and dad');
    heap.takeOut({ from: ['call mum'] });
    heap.takeOut({ from: ['call mum and dad'] });
    assert.equal(field.text, '');
  });

  it('keeps what is typed while tasks are taken out', () => {
    const { field, heap } = heapOf(WHOLE);
    heap.takeOut(MUM);
    field.type(`${field.text}\nbuy milk`);
    heap.takeOut(RENT);
    assert.equal(field.text, 'so tired\nbuy milk');
  });

  it('keeps what was typed since when a task is put back', () => {
    const { field, heap } = heapOf(WHOLE);
    heap.takeOut(MUM);
    field.type('buy milk');
    heap.putBack(MUM);
    assert.equal(field.text, 'buy milk\ncall mum');
  });
});
