import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RUN_CARD_WORDS, runCardOffer } from '../../src/ui/runcards.ts';
import type { Phase } from '../../src/ui/session.ts';

/** What each of three cards offers when the second is the card in hand. */
const offers = (phase: Phase) => [0, 1, 2].map((index) => runCardOffer({ phase, position: 1 }, index));

const NOT_AT_REST: readonly Phase[] = ['running', 'won', 'asked'];

describe('what a run card offers in Full mode', () => {
  it('lets the card in hand and the ones after it be opened while the card is at rest', () => {
    assert.deepEqual(offers('card'), ['done', 'open', 'open']);
  });

  for (const phase of NOT_AT_REST) {
    it(`offers only the way back to the card in hand while it is ${phase}, so nothing can drop the timer or the question`, () => {
      assert.deepEqual(offers(phase), ['done', 'backToIt', 'none']);
    });
  }

  it('offers nothing on any card once the whole run is dealt with', () => {
    for (const phase of ['card', ...NOT_AT_REST] as const) {
      assert.deepEqual([0, 1, 2].map((index) => runCardOffer({ phase, position: 3 }, index)), ['done', 'done', 'done']);
    }
  });

  it('says "Back to it" for the way back, which promises nothing but the return', () => {
    assert.equal(RUN_CARD_WORDS.backToIt, 'Back to it');
    assert.equal(RUN_CARD_WORDS.done, 'Done for today');
  });
});
