import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DESIGNED_FONT_ID, FONTS, THEME_FONTS, THEME_FONT_ID, fontInEffect } from '../../src/ui/fonts.ts';
import { DESIGNED_SHAPE_ID, SHAPES, shapeById } from '../../src/ui/shapes.ts';
import { THEMES } from '../../src/ui/themes.ts';

describe('shapes', () => {
  it('have unique ids, none of them the reserved "as designed" id', () => {
    const ids = SHAPES.map((shape) => shape.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes(DESIGNED_SHAPE_ID), false);
  });

  it('resolve by id, and "as designed" or an unknown id resolves to none', () => {
    assert.equal(shapeById('pill')?.radius, '999px');
    assert.equal(shapeById(DESIGNED_SHAPE_ID), null);
    assert.equal(shapeById('no-such-shape'), null);
  });
});

describe('fonts', () => {
  it('have unique ids, none of them a reserved id', () => {
    const ids = FONTS.map((font) => font.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const reserved of [THEME_FONT_ID, DESIGNED_FONT_ID]) assert.equal(ids.includes(reserved), false);
  });

  it('every font a theme names exists, and every such theme exists', () => {
    for (const [themeId, fontId] of Object.entries(THEME_FONTS)) {
      assert.ok(THEMES.some((theme) => theme.id === themeId), `no theme called ${themeId}`);
      assert.ok(FONTS.some((font) => font.id === fontId), `no font called ${fontId}`);
    }
  });

  it('follows the theme by default, and leaves the design alone for a theme that names no font', () => {
    assert.equal(fontInEffect(THEME_FONT_ID, 'newsprint')?.id, 'bookish');
    assert.equal(fontInEffect(THEME_FONT_ID, 'graphite'), null);
  });

  it('lets an explicit choice win over the theme, including "as designed"', () => {
    assert.equal(fontInEffect('grotesk', 'newsprint')?.id, 'grotesk');
    assert.equal(fontInEffect(DESIGNED_FONT_ID, 'newsprint'), null);
  });
});
