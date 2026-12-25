import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { PhoneNews } from '../../src/app/phone.ts';
import { WebPhone } from '../../src/app/webphone.ts';

/** What the page of a real phone has: the handler that the shell puts into it. */
function givePage(answer: unknown): unknown[] {
  const posted: unknown[] = [];
  const postMessage = async (call: unknown) => {
    posted.push(call);
    return answer;
  };
  Object.assign(globalThis, { window: { webkit: { messageHandlers: { focus: { postMessage } } } } });
  return posted;
}

describe('the real phone', () => {
  beforeEach(() => Object.assign(globalThis, { window: undefined }));

  it('is asked by name, with the input, and what it answers comes back', async () => {
    const posted = givePage(['tasks/a.md']);
    assert.deepEqual(await new WebPhone().ask('files.list', { folder: 'tasks' }), ['tasks/a.md']);
    assert.deepEqual(posted, [{ name: 'files.list', input: { folder: 'tasks' } }]);
  });

  it('is told that there is no input where a call has none', async () => {
    const posted = givePage(null);
    await new WebPhone().ask('timer.hide');
    assert.deepEqual(posted, [{ name: 'timer.hide', input: null }]);
  });

  it('is heard when it speaks up', () => {
    givePage(null);
    const heard: PhoneNews[] = [];
    new WebPhone().listen((news) => heard.push(news));
    window.focusFromPhone({ name: 'front' });
    assert.deepEqual(heard, [{ name: 'front' }]);
  });
});
