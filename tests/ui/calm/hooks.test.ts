import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FIRST_TIMER_SECONDS } from '../../../src/core/run.ts';
import { aboutBeforeWin } from '../../../src/ui/calm/hooks.ts';
import type { About } from '../../../src/ui/calm/hooks.ts';
import type { FocusSession } from '../../../src/ui/session.ts';
import { PACKING, openSession, renameNote, settle } from '../sessions.ts';

/** Follows the card as a screen does that is drawn each time it is told to look. */
function watcher(session: FocusSession) {
  let about: About | null = null;
  return () => (about = aboutBeforeWin(about, session))?.mini?.words;
}

describe('the mini task a win offers to tick', () => {
  it('is the one that was on the card, and not the next one that stands there by then', async () => {
    const { session } = await openSession({ tasks: [PACKING] });
    const look = watcher(session);
    assert.equal(look(), 'Fold the shirts');
    session.start();
    await session.didIt();
    assert.equal(session.card?.step, 'Weigh the bag');
    assert.equal(look(), 'Fold the shirts');
  });

  it('is still that one when the note gets another name', async () => {
    const { session, store } = await openSession({ tasks: [PACKING] });
    const look = watcher(session);
    look();
    session.start();
    await session.didIt();
    await renameNote(store, 'packing', 'Packing');
    await session.noteRenamed('packing', 'Packing');
    assert.equal(look(), 'Fold the shirts');
  });

  it('is none once the card was made smaller, though it had one before', async () => {
    const { session } = await openSession({ tasks: [PACKING] });
    const look = watcher(session);
    look();
    await session.stuck('scared');
    look();
    session.start();
    await session.didIt();
    assert.equal(look(), undefined);
  });

  it('is what the card says when the timer ran out before the card was ever drawn', async () => {
    const { session, clock } = await openSession({ tasks: [PACKING] });
    session.start();
    clock.advance(FIRST_TIMER_SECONDS);
    session.tick();
    await settle();
    assert.equal(session.getState().phase, 'won');
    assert.equal(watcher(session)(), 'Fold the shirts');
  });
});
