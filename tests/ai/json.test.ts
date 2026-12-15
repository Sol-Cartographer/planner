import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { extractJson, firstRecord, isRecord } from '../../src/ai/json.ts';

const UNREADABLE = {
  name: 'AiError',
  message: 'The reply from the model was not in a form Focus could read. Please try again.',
};

describe('extractJson', () => {
  it('parses a reply that is plain JSON', () => {
    assert.deepEqual(extractJson('{"step": "Open the letter."}'), { step: 'Open the letter.' });
    assert.deepEqual(extractJson('  [1, 2, 3]\n'), [1, 2, 3]);
  });

  it('parses JSON inside a labelled code fence', () => {
    const reply = '```json\n{"tasks": [{"title": "Call the dentist"}]}\n```';
    assert.deepEqual(extractJson(reply), { tasks: [{ title: 'Call the dentist' }] });
  });

  it('parses JSON inside an unlabelled code fence', () => {
    assert.deepEqual(extractJson('```\n["a", "b"]\n```'), ['a', 'b']);
  });

  it('parses a fenced reply with prose before and after it', () => {
    const reply = 'Here are your tasks:\n\n```json\n{"tasks": []}\n```\n\nLet me know how it goes!';
    assert.deepEqual(extractJson(reply), { tasks: [] });
  });

  it('skips a fence that does not hold JSON and uses one that does', () => {
    const reply = '```\nnot json\n```\nand then\n```json\n{"ok": true}\n```';
    assert.deepEqual(extractJson(reply), { ok: true });
  });

  it('parses an object surrounded by prose', () => {
    const reply = 'Sure. {"step": "Find the form {the blue one}."} Hope that helps.';
    assert.deepEqual(extractJson(reply), { step: 'Find the form {the blue one}.' });
  });

  it('parses an array surrounded by prose', () => {
    const reply = 'Tasks: [{"title": "Pay rent"}, {"title": "Book flight"}] Done.';
    assert.deepEqual(extractJson(reply), [{ title: 'Pay rent' }, { title: 'Book flight' }]);
  });

  it('prefers the outer structure when an object holds an array', () => {
    assert.deepEqual(extractJson('Result: {"tasks": [1, 2]} end'), { tasks: [1, 2] });
  });

  it('falls back to the other kind of bracket when the first does not parse', () => {
    assert.deepEqual(extractJson('See note [a]. {"ok": true}'), { ok: true });
  });

  it('throws when nothing in the reply is JSON', () => {
    for (const reply of ['', '   ', 'I could not do that.', '{"cut": "off', '{not: json}']) {
      assert.throws(() => extractJson(reply), UNREADABLE);
    }
  });
});

describe('isRecord', () => {
  it('accepts only JSON objects', () => {
    assert.equal(isRecord({}), true);
    assert.equal(isRecord({ a: 1 }), true);
    for (const value of [null, undefined, [], 'text', 3, true]) {
      assert.equal(isRecord(value), false);
    }
  });
});

describe('firstRecord', () => {
  it('returns the first element when it is an object', () => {
    assert.deepEqual(firstRecord([{ a: 1 }, { b: 2 }]), { a: 1 });
  });

  it('returns null for anything else', () => {
    for (const value of [[], ['text'], [null], { 0: {} }, 'text', null, undefined]) {
      assert.equal(firstRecord(value), null);
    }
  });
});
