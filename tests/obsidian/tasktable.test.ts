import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parse } from 'yaml';

import { taskTable } from '../../src/obsidian/tasktable.ts';

describe('the table of tasks', () => {
  it('shows the open tasks of the folder, the most urgent first, with due date and length', () => {
    const { filters, views } = parse(taskTable('Focus/tasks'));
    assert.deepEqual(filters.and, ['file.inFolder("Focus/tasks")', 'note.done.isEmpty()']);
    assert.deepEqual(views[0].groupBy, { property: 'note.urgency', direction: 'DESC' });
    assert.deepEqual(views[0].order, ['file.name', 'note.due', 'note.minutes']);
  });

  it('finds a folder with signs in its name that mean something in YAML', () => {
    assert.equal(parse(taskTable('Me #1/tasks')).filters.and[0], 'file.inFolder("Me #1/tasks")');
  });
});
