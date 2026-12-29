import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newsIn } from '../../src/ui/notenews.ts';
import type { FileReport, NoteNews } from '../../src/ui/notenews.ts';

const created = (path: string): FileReport => ({ before: null, after: path });
const modified = (path: string): FileReport => ({ before: path, after: path });
const deleted = (path: string): FileReport => ({ before: path, after: null });
const renamed = (before: string, after: string): FileReport => ({ before, after });

const NOTHING: NoteNews = { renamed: [], changed: [], plan: false };

function tells(what: string, reports: FileReport[], news: Partial<NoteNews>): void {
  it(what, () => assert.deepEqual(newsIn(reports), { ...NOTHING, ...news }));
}

describe('what the session is told when files change', () => {
  tells('nothing without a report', [], {});
  tells('a note that is new or was written in', [created('tasks/a.md'), modified('archive/b.md')], { changed: ['a', 'b'] });
  tells('a note that is gone', [deleted('tasks/a.md')], { changed: ['a'] });
  tells('a note with another name, and both its names', [renamed('tasks/a.md', 'tasks/b.md')], { renamed: [{ from: 'a', to: 'b' }] });
  tells('a plan that changed', [modified('plan.md')], { plan: true });
  tells('appointments that came or went', [deleted('appointments.md')], { plan: true });
  tells('nothing about Focus’s other notes', [modified('next.md'), modified('pause.txt'), modified('log/2026-12.md'), created('Tasks.base'), modified('tasks')], {});
});

describe('one change that is reported several times', () => {
  tells('is told once', [created('tasks/a.md'), modified('tasks/a.md'), modified('tasks/a.md')], { changed: ['a'] });
  tells('is no news when the note was there for a moment only', [created('tasks/a.md'), deleted('tasks/a.md')], {});
  tells('is a change when the file was replaced', [deleted('tasks/a.md'), created('tasks/a.md')], { changed: ['a'] });
  tells('is one rename, from the first name to the last', [renamed('tasks/a.md', 'tasks/b.md'), modified('tasks/b.md'), renamed('tasks/b.md', 'tasks/c.md')], {
    renamed: [{ from: 'a', to: 'c' }],
  });
  tells('is a note that is gone when it was renamed first', [renamed('tasks/a.md', 'tasks/b.md'), deleted('tasks/b.md')], { changed: ['a'] });
});

describe('a note that was moved', () => {
  tells('to the other shelf keeps its name, so it only changed', [renamed('tasks/a.md', 'archive/a.md')], { changed: ['a'] });
  tells('to the other shelf by sync is told once', [created('archive/a.md'), deleted('tasks/a.md')], { changed: ['a'] });
  tells('off the shelves is gone', [renamed('tasks/a.md', 'Old/a.md')], { changed: ['a'] });
  tells('onto a shelf is new', [renamed('Old/a.md', 'tasks/a.md')], { changed: ['a'] });
});
