import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  MAX_STARS,
  TIMBER_PER_STAGE,
  nextStage,
  stars,
  structures,
} from '../../src/core/island.ts';

/** Thirteen stages in all: 3 + 2 + 2 + 3 + 3. */
const TIMBER_FOR_EVERYTHING = 13 * TIMBER_PER_STAGE;

function builtStages(timber: number): number[] {
  return structures(timber).map((structure) => structure.built);
}

describe('structures', () => {
  it('lists the five buildings in order, with nothing built at the start', () => {
    assert.deepEqual(structures(0), [
      { id: 'lighthouse', name: 'Lighthouse', stages: 3, built: 0 },
      { id: 'hut', name: 'Hut', stages: 2, built: 0 },
      { id: 'dock', name: 'Dock', stages: 2, built: 0 },
      { id: 'garden', name: 'Garden', stages: 3, built: 0 },
      { id: 'observatory', name: 'Observatory', stages: 3, built: 0 },
    ]);
  });

  it('builds one stage for every two timber', () => {
    assert.deepEqual(builtStages(1), [0, 0, 0, 0, 0]);
    assert.deepEqual(builtStages(2), [1, 0, 0, 0, 0]);
    assert.deepEqual(builtStages(3), [1, 0, 0, 0, 0]);
    assert.deepEqual(builtStages(4), [2, 0, 0, 0, 0]);
  });

  it('finishes a building before starting the next', () => {
    assert.deepEqual(builtStages(6), [3, 0, 0, 0, 0]);
    assert.deepEqual(builtStages(8), [3, 1, 0, 0, 0]);
    assert.deepEqual(builtStages(15), [3, 2, 2, 0, 0]);
  });

  it('stops at a finished island however much timber there is', () => {
    assert.deepEqual(builtStages(TIMBER_FOR_EVERYTHING), [3, 2, 2, 3, 3]);
    assert.deepEqual(builtStages(TIMBER_FOR_EVERYTHING + 500), [3, 2, 2, 3, 3]);
  });

  it('never has fewer stages with more timber', () => {
    for (let timber = 0; timber < TIMBER_FOR_EVERYTHING; timber += 1) {
      const now = builtStages(timber);
      const later = builtStages(timber + 1);
      now.forEach((built, index) => assert.ok((later[index] ?? 0) >= built));
    }
  });

  it('treats a negative total as nothing', () => {
    assert.deepEqual(builtStages(-4), [0, 0, 0, 0, 0]);
  });
});

describe('nextStage', () => {
  it('starts with the lighthouse, a full stage away', () => {
    assert.deepEqual(nextStage(0), {
      structure: { id: 'lighthouse', name: 'Lighthouse', stages: 3, built: 0 },
      timberNeeded: 2,
    });
  });

  it('counts timber already put towards the stage', () => {
    assert.equal(nextStage(1)?.timberNeeded, 1);
    assert.equal(nextStage(2)?.timberNeeded, 2);
    assert.equal(nextStage(5)?.timberNeeded, 1);
  });

  it('moves to the next building when one is finished', () => {
    assert.deepEqual(nextStage(6), {
      structure: { id: 'hut', name: 'Hut', stages: 2, built: 0 },
      timberNeeded: 2,
    });
  });

  it('names the last stage of the last building just before the end', () => {
    assert.deepEqual(nextStage(TIMBER_FOR_EVERYTHING - 1), {
      structure: { id: 'observatory', name: 'Observatory', stages: 3, built: 2 },
      timberNeeded: 1,
    });
  });

  it('is null when everything is built', () => {
    assert.equal(nextStage(TIMBER_FOR_EVERYTHING), null);
    assert.equal(nextStage(TIMBER_FOR_EVERYTHING + 7), null);
  });
});

describe('stars', () => {
  it('is one star per stone', () => {
    assert.equal(stars(0), 0);
    assert.equal(stars(5), 5);
  });

  it('stops at a full sky', () => {
    assert.equal(stars(MAX_STARS), 12);
    assert.equal(stars(MAX_STARS + 30), 12);
  });

  it('is never negative', () => {
    assert.equal(stars(-2), 0);
  });
});
