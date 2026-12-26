import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_STEP, suggestStep } from '../../src/core/firststep.ts';

describe('suggestStep', () => {
  it('fits the step to the verb the title opens with', () => {
    assert.equal(suggestStep('Call the dentist'), 'Find the number for the dentist. You can stop there.');
    assert.equal(suggestStep('Email Sam about the delay'), 'Open a draft to Sam about the delay. Write one ugly sentence.');
    assert.equal(suggestStep('Renew the gym'), 'Find the page or form for the gym and leave it open.');
    assert.equal(suggestStep('Write project update'), 'Open a blank note and write one rough line for project update.');
    assert.equal(suggestStep('Review lease.'), 'Open lease and look at only the first part.');
    assert.equal(suggestStep('Tidy the desk'), 'Touch one piece of the desk. You can stop there.');
    assert.equal(suggestStep('Buy printer ink'), 'Open the shop page and find printer ink.');
  });

  it('prefers the longer phrase when a title opens with one', () => {
    assert.equal(suggestStep('Reply to the landlord'), 'Open a draft to the landlord. Write one ugly sentence.');
    assert.equal(suggestStep('Write to the council'), 'Open a draft to the council. Write one ugly sentence.');
  });

  it('ignores case, and punctuation after the verb', () => {
    assert.equal(suggestStep('CALL: the bank'), 'Find the number for the bank. You can stop there.');
  });

  it('says "it" when the title is only a verb', () => {
    assert.equal(suggestStep('Call'), 'Find the number for it. You can stop there.');
  });

  it('does not mistake a longer word for a verb, and falls back when nothing fits', () => {
    assert.equal(suggestStep('Callback form'), DEFAULT_STEP);
    assert.equal(suggestStep('Taxes'), DEFAULT_STEP);
    assert.equal(suggestStep(''), DEFAULT_STEP);
  });

  it('leaves it to the key under it to say for how long', () => {
    for (const title of ['Taxes', 'Tidy the desk']) assert.doesNotMatch(suggestStep(title), /minute/);
  });
});
