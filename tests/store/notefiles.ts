import type { MemorySeed } from '../../src/store/memory.ts';
import type { Files } from '../../src/store/files.ts';
import { withFields } from '../../src/store/frontmatter.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { NoteStore } from '../../src/store/notes.ts';
import { blockLine } from '../../src/store/plannote.ts';
import { newNote } from '../../src/store/tasknote.ts';
import { appointmentLine, progressToFrontmatter, timerToFrontmatter } from '../../src/store/vaultnotes.ts';
import { TODAY } from '../helpers.ts';

const lines = (list: readonly string[]) => list.map((line) => `${line}\n`).join('');

/** The notes in these files, as they are read on the tests' day. */
export const noteStore = (files: Files) => new NoteStore(files, () => TODAY);

/** The notes that hold what a seed says, as Focus would have written them. */
export function filesFor(seed: MemorySeed = {}): MemoryFiles {
  const { tasks = [], archived = [], tray, appointments, blocks, progress, timer, dailyLogs = {} } = seed;
  const files = new MemoryFiles();
  const { texts } = files;
  for (const task of tasks) texts.set(`${archived.includes(task.id) ? 'archive' : 'tasks'}/${task.id}.md`, newNote(task));
  for (const [day, text] of Object.entries(dailyLogs)) texts.set(`log/${day}.md`, text);
  if (tray !== undefined) texts.set('tray.md', lines(tray.map((thought) => `- ${thought}`)));
  if (appointments !== undefined) texts.set('appointments.md', lines(appointments.map(appointmentLine)));
  if (blocks !== undefined) texts.set('plan.md', lines(blocks.map(blockLine)));
  if (progress !== undefined) texts.set('island.md', withFields('', progressToFrontmatter(progress)));
  if (timer !== undefined) texts.set('timer.md', withFields('', timerToFrontmatter(timer)));
  return files;
}
