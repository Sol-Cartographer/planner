import { describe } from 'node:test';

import { testDaysOfEveryStore } from './everystore.days.ts';
import { testTasksOfEveryStore } from './everystore.tasks.ts';
import { filesFor, noteStore } from './notefiles.ts';

describe('NoteStore', () => {
  testTasksOfEveryStore((seed) => noteStore(filesFor(seed)));
  testDaysOfEveryStore((seed) => noteStore(filesFor(seed)));
});
