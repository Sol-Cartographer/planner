import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contrast, luminance, mix } from '../../src/ui/contrast.ts';

test('luminance runs from 0 for black to 1 for white', () => {
  assert.equal(luminance('#000000'), 0);
  assert.equal(luminance('#FFFFFF'), 1);
});

test('contrast is 21 for black on white, either way round, and 1 for a colour on itself', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(contrast('#FFFFFF', '#000000'), contrast('#000000', '#FFFFFF'));
  assert.equal(contrast('#336699', '#336699'), 1);
});

test('a mix takes its share of every channel', () => {
  assert.equal(mix('#000000', '#FF8040', 0), '#000000');
  assert.equal(mix('#000000', '#FF8040', 0.5), '#804020');
  assert.equal(mix('#000000', '#ff8040', 1), '#FF8040');
});
