import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import type { ClockLook, Look, PartsLook } from '../../src/settings.ts';
import { PARTS, clockChosen, coloursChosen, lettersChosen, partsChosen, shapeChosen } from '../../src/ui/lookwords.ts';
import { UNKNOWN_SURROUNDINGS } from '../../src/ui/surroundings.ts';

const { look: DEFAULT_LOOK } = DEFAULT_SETTINGS;
const look = (changes: Partial<Look>): Look => ({ ...DEFAULT_LOOK, ...changes });

describe('what is said beside each heading', () => {
  const colours: Array<[string, Partial<Look>]> = [
    ['Graphite', {}],
    ['Bone and Fig', { theme: 'bone', darkTheme: 'fig' }],
    ['Your own', { theme: 'own' }],
    ['Match this device', { theme: 'match' }],
  ];
  for (const [words, changes] of colours) {
    it(`names the colours: ${words}`, () => assert.equal(coloursChosen(look(changes), UNKNOWN_SURROUNDINGS), words));
  }

  it('names the shape', () => {
    assert.equal(shapeChosen(DEFAULT_LOOK), 'As designed');
    assert.equal(shapeChosen(look({ shape: 'tall-arch' })), 'Tall arch');
  });

  const letters: Array<[string, Partial<Look>]> = [
    ['The theme’s own', {}],
    ['As designed', { font: 'designed' }],
    ['Bookish, largest', { font: 'bookish', size: 1.3 }],
    ['Futura', { font: 'named', fontName: 'Futura' }],
  ];
  for (const [words, changes] of letters) {
    it(`names the letters: ${words}`, () => assert.equal(lettersChosen(look(changes)), words));
  }

  const clocks: Array<[string, ClockLook]> = [
    ['Minutes, Seconds, Progress line', { minutes: true, seconds: true, line: true }],
    ['Minutes', { minutes: true, seconds: false, line: false }],
    ['Progress line', { minutes: false, seconds: true, line: true }],
    ['Nothing', { minutes: false, seconds: true, line: false }],
  ];
  for (const [words, clock] of clocks) {
    it(`names what the timer shows: ${words}`, () => assert.equal(clockChosen(clock), words));
  }

  it('says whether anything is out of sight', () => {
    const none = Object.fromEntries(Object.keys(DEFAULT_LOOK.parts).map((part) => [part, false])) as unknown as PartsLook;
    assert.equal(partsChosen(DEFAULT_LOOK.parts), 'Everything');
    assert.equal(partsChosen({ ...DEFAULT_LOOK.parts, energy: false }), 'Some of it');
    assert.equal(partsChosen(none), 'Only the card');
  });
});

it('every part has a switch', () => {
  assert.deepEqual(PARTS.map(({ id }) => id).sort(), Object.keys(DEFAULT_LOOK.parts).sort());
});
