import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Task } from '../../src/core/types.ts';
import type { LayoutId } from '../../src/settings.ts';
import { LAYOUTS } from '../../src/ui/layouts.ts';
import { drawFocus } from './drawn.ts';
import { URGENT, openSession } from './sessions.ts';

/** All that a design says around the card of this task. */
async function wordsAround(task: Partial<Task>, layout: LayoutId): Promise<string> {
  const { session } = await openSession({ tasks: [{ ...URGENT, ...task }], layout });
  return (await drawFocus(session)).page().body.textContent;
}

/** Two designs say in words of their own how short a look is. */
const LOOKS: Partial<Record<LayoutId, RegExp>> = { sill: /2-min look/, brace: /Just look for 2 minutes/ };

describe('how long Start runs', () => {
  for (const { id, name } of LAYOUTS) {
    it(`is said on the card in ${name}`, async () => {
      assert.match(await wordsAround({ timer: 12 }, id), /12 minutes, then you may stop/);
    });

    it(`is said of a look in ${name}`, async () => {
      assert.match(await wordsAround({ timer: 12, flaggedDread: true }, id), LOOKS[id] ?? /2 minutes, then you may stop/);
    });
  }
});
