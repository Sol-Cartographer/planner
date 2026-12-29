import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { leftOver, tasksFoundIn, tasksFromLines } from '../../src/core/heap.ts';

const titles = (tasks: readonly { title: string }[]) => tasks.map(({ title }) => title);
const taken = (...from: string[]) => [{ from }];

describe('the tasks of a heap', () => {
  it('are without one whose words were never said', () => {
    const heap = 'call mum, so tired';
    const tasks = [
      { title: 'Call mum', from: ['call mum'] },
      { title: 'Book a holiday', from: ['book a holiday'] },
    ];
    assert.deepEqual(titles(tasksFoundIn(heap, tasks)), ['Call mum']);
  });

  const cases: [string, string, string, boolean][] = [
    ['blank space', 'call   mum\nabout sunday', 'call mum about sunday', true],
    ['capitals', 'CALL Mum', 'call mum', true],
    ['the shape of a quote', 'pay mum’s bill', "pay mum's bill", true],
    ['signs that mean something in a pattern', 'learn C++ (again?)', 'learn C++ (again?)', true],
    ['a word that only begins the same', 'the taxi was late', 'tax', false],
    ['another spelling', 'cal mum', 'call mum', false],
    ['nothing but a comma', 'milk, eggs', ',', false],
    ['nothing at all', 'milk, eggs', '', false],
  ];
  for (const [what, heap, from, isFound] of cases) {
    it(`${isFound ? 'are found in spite of' : 'are not found by'} ${what}`, () => {
      assert.equal(tasksFoundIn(heap, [{ title: 'A task', from: [from] }]).length, isFound ? 1 : 0);
    });
  }

  it('keep only those of their words that were said', () => {
    const [task] = tasksFoundIn('call mum', [{ title: 'Call mum', from: ['call mum', 'ring mum'] }]);
    assert.deepEqual(task?.from, ['call mum']);
  });

  it('have the words in the body that the title leaves out', () => {
    const [task] = tasksFoundIn('call mum, her number is 555 0134', [
      { title: 'Call mum', from: ['call mum, her number is 555 0134'] },
    ]);
    assert.equal(task?.body, 'call mum, her number is 555 0134');
  });

  it('have no body when the title says it all', () => {
    const [task] = tasksFoundIn('call mum!', [{ title: 'Call mum', from: ['call mum!'] }]);
    assert.equal(task?.body, undefined);
  });

  it('are forty at most, and the words of the others are left over', () => {
    const lines = Array.from({ length: 45 }, (_, index) => `chore ${index + 1}`);
    const heap = lines.join('\n');
    const tasks = tasksFoundIn(heap, lines.map((line) => ({ title: line, from: [line] })));
    assert.equal(tasks.length, 40);
    assert.equal(leftOver(heap, tasks), lines.slice(40).join('\n'));
  });
});

describe('what is left over of a heap', () => {
  const cases: [string, string, string[], string][] = [
    ['is all of it when nothing was taken', '- call mum\n\nso tired', [], '- call mum\nso tired'],
    ['is nothing when all was taken', 'call mum. buy milk!', ['call mum', 'buy milk'], ''],
    ['has no orphaned bullet', '- call mum\n- so tired', ['call mum'], '- so tired'],
    ['has no orphaned number', '1. call mum\n2) buy milk', ['call mum', 'buy milk'], ''],
    ['has no orphaned box', '- [ ] call mum', ['call mum'], ''],
    ['has no orphaned comma', 'so tired, call mum, and sad', ['call mum'], 'so tired\nand sad'],
    ['has no orphaned dash', 'call mum - she is ill', ['call mum'], 'she is ill'],
    ['has no lone word that joined two tasks', 'call mum and buy milk', ['call mum', 'buy milk'], ''],
    ['keeps the end of a sentence', 'So tired. Call mum. It rains.', ['Call mum'], 'So tired.\nIt rains.'],
    ['keeps a number that was said', 'call mum at 5', ['call mum at'], '5'],
    ['keeps an emoji', 'call mum 😭', ['call mum'], '😭'],
    ['keeps the bullet of a line that was cut', '- so tired, call mum', ['call mum'], '- so tired'],
    ['is cut where the words go over two lines', 'sad call\nmum tired', ['call mum'], 'sad\ntired'],
    ['loses words that were said twice in both places', 'call mum. Sad. Mum, call her', ['call mum', 'Mum, call her'], 'Sad.'],
  ];
  for (const [what, heap, from, left] of cases) {
    it(what, () => assert.equal(leftOver(heap, taken(...from)), left));
  }

  it('has the words of a task again that was not taken', () => {
    const [mum] = tasksFoundIn('call mum\nbuy milk', [
      { title: 'Call mum', from: ['call mum'] },
      { title: 'Buy milk', from: ['buy milk'] },
    ]);
    assert.equal(leftOver('call mum\nbuy milk', mum ? [mum] : []), 'buy milk');
  });

  it('takes words where they stand by themselves before it cuts them out of others', () => {
    assert.equal(leftOver('oat milk\nmilk', taken('milk')), 'oat milk');
  });

  it('does not look elsewhere for words that two tasks share', () => {
    const tasks = [{ from: ['the vet'] }, { from: ['call mum and the vet'] }];
    assert.equal(leftOver('call mum and the vet\nthe vet bill was high', tasks), 'the vet bill was high');
  });
});

describe('a heap without an assistant', () => {
  it('makes a task of each line, without its bullet, number or box', () => {
    const heap = '- call mum\n2. buy milk\n\n- [ ] pay rent\n-\nso tired';
    assert.deepEqual(titles(tasksFromLines(heap)), ['call mum', 'buy milk', 'pay rent', 'so tired']);
  });

  it('stays one task when it is one long line', () => {
    const heap = 'call mum and buy milk, then pay rent';
    assert.deepEqual(titles(tasksFromLines(heap)), [heap]);
  });

  it('leaves nothing over when every line is taken, the same line twice too', () => {
    const heap = 'milk\noat milk\nmilk';
    assert.equal(leftOver(heap, tasksFromLines(heap)), '');
  });
});
