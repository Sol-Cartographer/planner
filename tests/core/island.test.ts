import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MAX_STARS, TIMBER_PER_STAGE, islandInWords, islandNumber, nextLine, stars, structures } from '../../src/core/island.ts';

/** Thirteen stages an island: 3 + 2 + 2 + 3 + 3. */
const STAGES_PER_ISLAND = 13;

/** More than a year of daily use brings. */
const A_LOT_OF_TIMBER = 2000;

function builtStages(timber: number): number[] {
  return structures(timber).map((structure) => structure.built);
}

describe('the first island', () => {
  it('has five buildings in order, with nothing built at the start', () => {
    assert.deepEqual(structures(0), [
      { id: 'lighthouse', name: 'Lighthouse', stages: 3, built: 0 },
      { id: 'hut', name: 'Hut', stages: 2, built: 0 },
      { id: 'dock', name: 'Dock', stages: 2, built: 0 },
      { id: 'garden', name: 'Garden', stages: 3, built: 0 },
      { id: 'observatory', name: 'Observatory', stages: 3, built: 0 },
    ]);
  });

  const stages: [number, number[]][] = [
    [-4, [0, 0, 0, 0, 0]],
    [1, [0, 0, 0, 0, 0]],
    [2, [1, 0, 0, 0, 0]],
    [3, [1, 0, 0, 0, 0]],
    [6, [3, 0, 0, 0, 0]],
    [8, [3, 1, 0, 0, 0]],
    [15, [3, 2, 2, 0, 0]],
    [25, [3, 2, 2, 3, 2]],
    [26, [3, 2, 2, 3, 3]],
  ];
  for (const [timber, built] of stages) {
    it(`has ${built.join(', ')} stages with ${timber} timber`, () => assert.deepEqual(builtStages(timber), built));
  }
});

describe('the island in front', () => {
  const numbers: [number, number][] = [
    [0, 1],
    [26, 1],
    [27, 1],
    [28, 2],
    [53, 2],
    [54, 3],
    [300, 12],
  ];
  for (const [timber, number] of numbers) {
    it(`is number ${number} with ${timber} timber`, () => assert.equal(islandNumber(timber), number));
  }

  it('comes there with its first stage built', () => {
    assert.deepEqual(builtStages(28), [1, 0, 0, 0, 0]);
  });

  it('begins with the lighthouse, and goes on with another building than the one before it', () => {
    const firstTwo = [28, 54, 80].map((timber) => structures(timber).slice(0, 2).map(({ id }) => id));
    assert.deepEqual(firstTwo, [['lighthouse', 'dock'], ['lighthouse', 'garden'], ['lighthouse', 'observatory']]);
  });
});

describe('as timber grows', () => {
  it('every two of it build one more stage, and none that was built is lost', () => {
    for (let timber = 0; timber <= A_LOT_OF_TIMBER; timber += 1) {
      const onHorizon = (islandNumber(timber) - 1) * STAGES_PER_ISLAND;
      const inFront = builtStages(timber).reduce((sum, built) => sum + built, 0);
      assert.equal(onHorizon + inFront, Math.floor(timber / TIMBER_PER_STAGE));
    }
  });

  it('no building of the island in front ever has fewer stages', () => {
    for (let timber = 0; timber < A_LOT_OF_TIMBER; timber += 1) {
      if (islandNumber(timber + 1) > islandNumber(timber)) continue;
      const later = builtStages(timber + 1);
      builtStages(timber).forEach((built, index) => assert.ok((later[index] ?? 0) >= built));
    }
  });
});

describe('nextLine', () => {
  const lines: [number, string][] = [
    [0, 'Next on the island: the lighthouse, 2 timber away.'],
    [6, 'Next on the island: the hut, 2 timber away.'],
    [9, 'Next on the island: more of the hut, 1 timber away.'],
    [25, 'Next on the island: more of the observatory, 1 timber away.'],
    [26, 'This island is finished, and a new one is 2 timber away.'],
    [27, 'This island is finished, and a new one is 1 timber away.'],
    [28, 'Next on the new island: more of the lighthouse, 2 timber away.'],
    [32, 'Next on the new island: the dock, 2 timber away.'],
    [52, 'This island is finished, and a new one is 2 timber away.'],
  ];
  for (const [timber, line] of lines) {
    it(`is “${line}” with ${timber} timber`, () => assert.equal(nextLine(timber), line));
  }
});

describe('islandInWords', () => {
  const words: [number, string][] = [
    [1, 'Your island, waiting to be built'],
    [2, 'Your island, with a lighthouse'],
    [9, 'Your island, with a lighthouse and a hut'],
    [27, 'Your island, with a lighthouse, a hut, a dock, a garden and an observatory'],
    [28, 'Your 2nd island, with a lighthouse. 1 finished island on the horizon.'],
    [60, 'Your 3rd island, with a lighthouse and a garden. 2 finished islands on the horizon.'],
    [300, 'Your 12th island, with a lighthouse, an observatory and a hut. 11 finished islands on the horizon.'],
  ];
  for (const [timber, said] of words) {
    it(`is “${said}” with ${timber} timber`, () => assert.equal(islandInWords(timber), said));
  }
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
