import { describe } from 'node:test';

import { NoteStore } from '../../src/store/notes.ts';
import { testDaysOfEveryStore } from './everystore.days.ts';
import { testTasksOfEveryStore } from './everystore.tasks.ts';
import { filesFor } from './notefiles.ts';

describe('NoteStore', () => {
  testTasksOfEveryStore((seed) => new NoteStore(filesFor(seed)));
  testDaysOfEveryStore((seed) => new NoteStore(filesFor(seed)));
});
