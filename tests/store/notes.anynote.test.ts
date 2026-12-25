import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { removeMiniTask, renameMiniTask, tickMiniTask } from '../../src/core/minitasks.ts';
import type { Task } from '../../src/core/types.ts';
import { MemoryFiles } from '../../src/store/memoryfiles.ts';
import { TODAY } from '../helpers.ts';
import { seededRandom } from '../random.ts';
import { noteStore } from './notefiles.ts';

/**
 * Notes put together from lines a person might have typed, each taken through one change. The value
 * of a property of ours stands between « and », and the lines of a mini task between ‹ and ›, so what
 * the note has to be afterwards is known without asking the code under test.
 */

const OURS: Record<string, string[]> = {
  title: ['title:« Call mum»', 'title:« "Call: mum"» # the car', '"title" :« >-\n  Call\n\n  mum»\n', 'title:« Call: mum»', 'title:« 42»', "title:« '🎉 #1'»"],
  why: ['why:«»', "why:« 'It is time'»", 'why:« It\n  is time»'],
  step: ['step:« |\n  Find it\n  # and dial»\n\n', 'step:«\n- find it\n- dial»'],
  minutes: ['minutes:« 25»', 'minutes:« "40"»   ', 'minutes:« half an hour»', 'minutes:«\t40»'],
  urgency: ['urgency:« 8»', 'urgency:«» # ask Sam'],
  'comes-back': ['comes-back:« Weekly»', 'comes-back:« every monday» # or tuesday', 'comes-back:«»'],
  due: ['due:« 2026-12-24» # soon', 'due:« next friday»', "'due':« \"2026-12-24\"»", 'due:«»   ', 'due: 2026-01-01\ndue:« 2026-12-24»'],
  timer: ['timer:« 20» # minutes', 'timer:« "a while"»'],
  done: ['done:«»', 'done:« ~»'],
  source: ['source:« "[[Projects/Car]]"»', 'source:« Projects/Car»'],
};

const THEIRS = [
  'tags:\n- home\n-   car',
  'tags:\n    - home',
  'aliases: [a,  "b # c"]',
  'project:\n  due: 2026-01-01\n  title: "x"',
  '# mine',
  '',
  '  ',
  'words: >-\n  over\n\n  lines',
  'Some words',
  'note: a: b',
];

const BODIES = [
  '',
  'Text\non two lines',
  '\nText\n---\ntitle: not a property\n---\n',
  '\n‹- [ ] Find the letter\n  in the drawer\n\n  or the box\n›* [x] Post it\n',
  '\tFurther in.\n\n\n1. [x] Ask Sam\n‹2. [ ]  Find the  letter \n›Text\n',
  '```\n- [ ] only code\n```\n‹- [ ] Find the letter\n\t- under it\n›- [ ] Post it',
];

/** Every property, in the order they are added, with what a note without it gets. */
const ADDED: Record<string, string> = {
  title: ' Call mum',
  why: '',
  step: ' Open it and look for two minutes.',
  'pick-up': '',
  minutes: '',
  urgency: '',
  due: '',
  'comes-back': '',
  timer: '',
  'review-on': '',
  'waiting-on': '',
  created: ` ${TODAY}`,
  done: '',
  'last-done': '',
  deferrals: ' 0',
  'last-deferred': '',
  dread: ' false',
  expected: '',
  felt: '',
  starts: ' 0',
  'last-started': '',
  source: '',
};

/** The property each change is about, and what has to stand behind its colon afterwards. */
const PROPERTY_CHANGES: Array<[string, string, Partial<Task>]> = [
  ['title', ' "New: words"', { title: 'New: words' }],
  ['why', ' New', { why: 'New' }],
  ['step', ' "Line one\\nline two"', { step: 'Line one\nline two' }],
  ['pick-up', ' Page two.', { pickUp: 'Page two.' }],
  ['minutes', ' 30', { minutes: 30 }],
  ['urgency', ' 9', { urgency: 9 }],
  ['due', ' 2027-01-05', { due: '2027-01-05' }],
  ['comes-back', ' every 3 days', { comesBack: 'every 3 days' }],
  ['timer', ' 12', { timer: 12 }],
  ['review-on', ' 2027-01-05', { reviewOn: '2027-01-05' }],
  ['waiting-on', ' "@kim"', { waitingOn: '@kim' }],
  ['created', ' 2026-12-01', { created: '2026-12-01' }],
  ['done', ' 2026-12-15', { done: TODAY }],
  ['last-done', ' 2026-12-15T09:12:00', { lastDone: `${TODAY}T09:12:00` }],
  ['deferrals', ' 3', { deferrals: 3 }],
  ['last-deferred', ' 2026-12-15', { lastDeferred: TODAY }],
  ['dread', ' true', { flaggedDread: true }],
  ['expected', ' 7', { expected: 7 }],
  ['felt', ' 2', { felt: 2 }],
  ['starts', ' 1', { starts: 1 }],
  ['last-started', ' 2026-12-15', { lastStarted: TODAY }],
  ['source', ' "[[Projects/Boat]]"', { source: 'Projects/Boat' }],
];

const theLetter = (task: Task) => task.miniTasks.findIndex(({ text }) => text === 'Find the letter');

/** What each change to the mini task does to its lines. */
const LIST_CHANGES: Array<[(lines: string) => string, (task: Task) => Task]> = [
  [(lines) => lines.replace('[ ]', '[x]'), (task) => tickMiniTask(task, theLetter(task), true)],
  [(lines) => lines.replace(/Find the +letter ?/, 'Get it'), (task) => renameMiniTask(task, theLetter(task), 'Get it')],
  [() => '', (task) => removeMiniTask(task, theLetter(task))],
];

const RANDOM_NOTES = 300;
const random = seededRandom(20261215);
const oneOf = <Thing>(list: readonly Thing[]): Thing => list[Math.floor(random() * list.length)]!;

function randomNote() {
  const ours = Object.keys(OURS).filter(() => random() < 0.6);
  const pieces = [...ours.map((key) => ({ key, text: oneOf(OURS[key]!) })), ...THEIRS.filter(() => random() < 0.3).map((text) => ({ key: '', text }))];
  const hasBlock = random() < 0.9;
  const body = oneOf(BODIES);
  // A note on one line does not say what its line breaks are.
  const lineBreaks = hasBlock || body.includes('\n') ? ['\n', '\r\n'] : ['\n'];
  return { pieces: pieces.sort(() => random() - 0.5), hasBlock, body, mark: oneOf(['', '\uFEFF']), lineBreak: oneOf(lineBreaks) };
}

type Note = ReturnType<typeof randomNote>;

function textOf({ pieces, hasBlock, body, mark, lineBreak }: Note): string {
  const block = hasBlock ? ['---', ...pieces.map(({ text }) => text), '---', ''].join('\n') : '';
  return (mark + block + body).replace(/[«»‹›]/g, '').replaceAll('\n', lineBreak);
}

/** The note with these values where the old ones stood, and with the properties it did not have at the end. */
function withValues(note: Note, values: Record<string, string> = {}): Note {
  const there = note.hasBlock ? note.pieces : [];
  const has = (name: string) => there.some(({ key }) => key === name);
  const rewritten = there.map(({ key, text }) => {
    if (key in values) return { key, text: text.replace(/«[^»]*»/, () => values[key]!) };
    // Without an urgency key, 25 minutes was only ever Focus's own guess.
    return text === 'minutes:« 25»' && !has('urgency') ? { key, text: 'minutes:' } : { key, text };
  });
  const added = Object.keys(ADDED).filter((key) => !has(key)).map((key) => ({ key, text: `${key}:${values[key] ?? ADDED[key]}` }));
  return { ...note, hasBlock: true, pieces: [...rewritten, ...added] };
}

async function changedThroughStore(note: Note, change: (task: Task) => Task): Promise<string | undefined> {
  const files = new MemoryFiles({ 'tasks/Call mum.md': textOf(note) });
  const store = noteStore(files);
  const [asItWas] = await store.loadTasks();
  assert.deepEqual(await store.changeTask('Call mum', change), change(asItWas!));
  return files.texts.get('tasks/Call mum.md');
}

describe('changing any note', () => {
  it('touches only the value of the property that changed, and adds the ones that are missing', async () => {
    for (let count = 0; count < RANDOM_NOTES; count += 1) {
      const note = randomNote();
      const [key, value, fields] = oneOf(PROPERTY_CHANGES);
      assert.equal(await changedThroughStore(note, (task) => ({ ...task, ...fields })), textOf(withValues(note, { [key]: value })));
    }
  });

  it('touches only the lines of the mini task that changed', async () => {
    for (let count = 0; count < RANDOM_NOTES; count += 1) {
      const note = { ...randomNote(), body: oneOf(BODIES.filter((body) => body.includes('‹'))) };
      const [linesAfter, change] = oneOf(LIST_CHANGES);
      const body = note.body.replace(/‹([^›]*)›/, (_, lines: string) => linesAfter(lines));
      assert.equal(await changedThroughStore(note, change), textOf(withValues({ ...note, body })));
    }
  });
});
