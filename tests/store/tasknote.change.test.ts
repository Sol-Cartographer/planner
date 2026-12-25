import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { addMiniTasks, tickMiniTask } from '../../src/core/minitasks.ts';
import type { Task } from '../../src/core/types.ts';
import { newNote, readTask, withTaskChanged } from '../../src/store/tasknote.ts';
import { TODAY, makeTask } from '../helpers.ts';

const changed = (text: string, change: (task: Task) => Task) => withTaskChanged(text, 'Call mum', TODAY, change);
const same = (task: Task) => task;

/** A note as Focus wrote them before there were ratings, with these lines among its properties. */
const oldNote = (...lines: string[]) => `---\ntitle: Call mum\n${lines.map((line) => `${line}\n`).join('')}---\n`;

describe('newNote', () => {
  it('has every property, the empty ones too, and then the text and the list', () => {
    const task = makeTask({ title: 'Call: mum', pickUp: 'Page two.', miniTasks: [{ text: 'Find it', done: false }] });
    const properties = [
      'title: "Call: mum"',
      'why:',
      'step: Open the file.',
      'minutes: 25',
      'urgency:',
      'due:',
      'review-on:',
      'waiting-on:',
      'created: 2026-12-01',
      'done:',
      'deferrals: 0',
      'last-deferred:',
      'dread: false',
      'expected:',
      'felt:',
      'starts: 0',
      'last-started:',
      'source:',
    ];
    assert.equal(newNote(task), `---\n${properties.join('\n')}\n---\n\nPage two.\n\n- [ ] Find it\n`);
    assert.deepEqual(readTask('task', newNote(task), TODAY), task);
  });

  it('ends with its properties when there is nothing to say under them', () => {
    assert.match(newNote(makeTask()), /\nsource:\n---\n$/);
  });
});

describe('withTaskChanged', () => {
  it('gives the very same text back when nothing changed, whatever is missing or cannot be read', () => {
    for (const text of ['', 'Text', '---\n---\n', '---\ndue: next friday\ntitle: a: b\n---\nText\n', newNote(makeTask())]) {
      assert.equal(changed(text, same), text);
    }
  });

  it('adds the properties that are missing the first time it changes a note, after those that are there', () => {
    const text = changed('---\ntags: [home]\ndue: 2026-12-24\n---\nText\n', (task) => ({ ...task, urgency: 8 }));
    const properties = text.slice(0, text.lastIndexOf('---')).split('\n').map((line) => line.split(':')[0]);
    assert.deepEqual(properties.slice(1, 8), ['tags', 'due', 'title', 'why', 'step', 'minutes', 'urgency']);
    assert.equal(readTask('Call mum', text, TODAY).urgency, 8);
    assert.equal(changed(text, (task) => ({ ...task, urgency: 9 })), text.replace('urgency: 8', 'urgency: 9'));
  });

  it('leaves what was typed and cannot be read, until that very field is changed', () => {
    const text = newNote(makeTask()).replace('due:', 'due: next friday').replace('urgency:', 'urgency: very');
    const rated = changed(text, (task) => ({ ...task, urgency: 8 }));
    assert.equal(rated, text.replace('urgency: very', 'urgency: 8'));
    assert.equal(changed(rated, (task) => ({ ...task, due: '2026-12-25' })), rated.replace('next friday', '2026-12-25'));
  });

  it('writes nothing for a value that means the same as what was typed', () => {
    const text = newNote(makeTask()).replace('minutes: 25', 'minutes: "9000"').replace('due:', 'due: 2027-1-5').replace('source:', 'source: Car');
    const task = readTask('Call mum', text, TODAY);
    assert.deepEqual([task.minutes, task.due, task.source], [480, '2027-01-05', 'Car']);
    assert.equal(changed(text, (now) => ({ ...now, minutes: 480, due: '2027-01-05', source: 'Car' })), text);
  });

  describe('for the 25 minutes Focus used to guess', () => {
    it('knows them by the missing urgency key, and never takes them for the person’s', () => {
      assert.equal(readTask('Call mum', oldNote('minutes: 25'), TODAY).minutes, null);
      assert.equal(readTask('Call mum', oldNote('minutes: 25', 'urgency:'), TODAY).minutes, 25);
      // Focus only ever guessed 25, and wrote it as a number.
      assert.equal(readTask('Call mum', oldNote('minutes: 40'), TODAY).minutes, 40);
      assert.equal(readTask('Call mum', oldNote('minutes: "25"'), TODAY).minutes, 25);
    });

    it('clears them with the first change, because that adds the key', () => {
      const changes = [(task: Task) => ({ ...task, urgency: 8 }), (task: Task) => addMiniTasks(task, ['Find the number'])];
      for (const change of changes) {
        const text = changed(oldNote('minutes: 25', 'due:'), change);
        assert.match(text, /\nminutes:\ndue:\n/);
        assert.equal(readTask('Call mum', text, TODAY).minutes, null);
      }
    });

    it('keeps 25 when that is what the person now says', () => {
      const text = changed(oldNote('minutes: 25'), (task) => ({ ...task, minutes: 25 }));
      assert.equal(readTask('Call mum', text, TODAY).minutes, 25);
    });
  });

  it('puts the first words under the properties below a blank line, with the line breaks of the note', () => {
    const add = (task: Task) => addMiniTasks({ ...task, pickUp: 'Page two.' }, ['Find it']);
    const text = newNote(makeTask());
    assert.equal(changed(text, add), `${text}\nPage two.\n\n- [ ] Find it\n`);
    assert.equal(changed(text.trimEnd(), add), `${text}Page two.\n\n- [ ] Find it\n`);
    const windows = text.replaceAll('\n', '\r\n');
    assert.equal(changed(windows, add), `${windows}\r\nPage two.\r\n\r\n- [ ] Find it\r\n`);
  });

  it('changes the text and leaves the properties, down to their spacing', () => {
    const text = newNote(makeTask({ miniTasks: [{ text: 'Find it', done: false }] })).replace('due:', 'due:   # soon');
    assert.equal(changed(text, (task) => tickMiniTask(task, 0, true)), text.replace('[ ]', '[x]'));
  });

  it('refuses a note whose properties cannot be changed safely', () => {
    assert.throws(() => changed('---\n{ title: Call mum }\n---\n', (task) => ({ ...task, urgency: 8 })), /cannot change safely/);
  });
});
