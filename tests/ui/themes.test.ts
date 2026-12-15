import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contrast } from '../../src/ui/contrast.ts';
import { CONTRAST_RULES, DEFAULT_THEME_ID, THEMES, themeById, themeStyle } from '../../src/ui/themes.ts';

test('contrast is 21 for black on white and 1 for a colour on itself', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(contrast('#336699', '#336699'), 1);
});

for (const theme of THEMES) {
  test(`${theme.name} meets every contrast rule`, () => {
    for (const rule of CONTRAST_RULES) {
      const ratio = contrast(theme.tokens[rule.text], theme.tokens[rule.on]);
      assert.ok(
        ratio >= rule.atLeast,
        `${rule.text} on ${rule.on} is ${ratio.toFixed(2)}:1, needs ${rule.atLeast}:1`,
      );
    }
  });
}

test('the contrast rules cover ink and muted on every surface the designs write them on', () => {
  const surfacesFor = (text: string) =>
    CONTRAST_RULES.filter((rule) => rule.text === text)
      .map((rule) => rule.on)
      .sort();
  assert.deepEqual(surfacesFor('ink'), ['body', 'ground', 'key', 'well']);
  assert.deepEqual(surfacesFor('muted'), ['body', 'ground', 'key', 'well']);
});

test('theme ids are unique and every colour is a six-digit hex', () => {
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  for (const theme of THEMES) {
    for (const colour of Object.values(theme.tokens)) assert.match(colour, /^#[0-9A-F]{6}$/);
  }
});

test('an unknown theme id falls back to the default', () => {
  assert.equal(themeById('no-such-theme').id, DEFAULT_THEME_ID);
});

test('themeStyle writes kebab-case custom properties', () => {
  const style = themeStyle(themeById('graphite'));
  assert.equal(style['--glass-ink'], '#EDF1F4');
  assert.equal(style['--accent'], '#FF8A3D');
});
