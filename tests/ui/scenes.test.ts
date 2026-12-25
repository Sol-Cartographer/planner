import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LayoutId } from '../../src/settings.ts';
import { drawFocus } from './drawn.ts';
import { OPENED_TODAY, openSession } from './sessions.ts';

/** How many finished islands stand on the horizon of this design. */
async function onHorizon(layout: LayoutId, timber: number): Promise<number> {
  const { session } = await openSession({ progress: { ...OPENED_TODAY, timber } });
  session.setLook({ ...session.getState().look, layout });
  const screen = await drawFocus(session);
  return screen.page().body.everything.filter((element) => element.matches('.focus-far')).length;
}

describe('the finished islands', () => {
  for (const layout of ['folio', 'brace', 'sill'] as const) {
    it(`come to the horizon in ${layout} when the next one has begun, and are never more than a handful`, async () => {
      assert.equal(await onHorizon(layout, 27), 0);
      assert.equal(await onHorizon(layout, 28), 1);
      assert.ok((await onHorizon(layout, 5000)) <= 5);
    });
  }
});
