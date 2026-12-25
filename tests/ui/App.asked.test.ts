import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newSavedTimer } from '../../src/core/timer.ts';
import { LAYOUTS } from '../../src/ui/layouts.ts';
import { drawFocus } from './drawn.ts';
import { URGENT, minutesBeforeNoon, openSession } from './sessions.ts';

describe('“Did you get to it?”', () => {
  const timer = newSavedTimer('urgent', 'start', minutesBeforeNoon(180), 300, null, 'Find the number.');

  for (const { id, name } of LAYOUTS) {
    it(`is asked in ${name} only after its task and the step it means`, async () => {
      const { session } = await openSession({ tasks: [URGENT], timer, layout: id });
      const screen = await drawFocus(session);
      assert.match(screen.page().body.textContent, /Urgent.*Find the number\..*Did you get to it\?/);
    });
  }
});
