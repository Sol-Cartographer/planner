import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

import { taskTable, withFolder } from '../../src/obsidian/tasktable.ts';

describe('the table of tasks', () => {
  it('shows the open tasks of the folder, the most urgent first, with due date, length, and the day that one put away is back', () => {
    const { filters, views } = parse(taskTable('Focus/tasks'));
    assert.deepEqual(filters.and, ['file.inFolder("Focus/tasks")', 'note.done.isEmpty()']);
    assert.deepEqual(views[0].groupBy, { property: 'note.urgency', direction: 'DESC' });
    assert.deepEqual(views[0].order, ['file.name', 'note.due', 'note.minutes', 'note.review-on']);
  });

  it('finds a folder with signs in its name that mean something in YAML', () => {
    assert.equal(parse(taskTable('Me #1/tasks')).filters.and[0], 'file.inFolder("Me #1/tasks")');
  });

  for (const [what, was, is] of [
    ['a plain name', 'Focus/tasks', 'Planner/tasks'],
    ['a name with signs in it', 'Focus/tasks', 'Me #1/tasks'],
    ['a long path', `${'Life and all the rest/'.repeat(5)}tasks`, 'Focus/tasks'],
  ] as const) {
    it(`goes along when its folder gets another path: ${what}`, () => assert.equal(withFolder(taskTable(was), was, is), taskTable(is)));
  }

  it('keeps whatever else the person changed in it', () => {
    const mine = (folder: string) => taskTable(folder).replace('Open tasks', 'What is left');
    assert.equal(withFolder(mine('Focus/tasks'), 'Focus/tasks', 'Planner/tasks'), mine('Planner/tasks'));
  });

  it('is left alone when the person changed the line about the folder', () => {
    const mine = taskTable('Focus/tasks').replace('"Focus/tasks"', '"Focus"');
    assert.equal(withFolder(mine, 'Focus/tasks', 'Planner/tasks'), mine);
  });
});
