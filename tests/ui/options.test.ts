import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DESIGNED_FONT_ID, FONTS, NAMED_FONT_ID, TEXT_SIZES, THEME_FONTS, THEME_FONT_ID, fontInEffect } from '../../src/ui/fonts.ts';
import { DESIGNED_SHAPE_ID, SHAPES, shapeById } from '../../src/ui/shapes.ts';
import { UNKNOWN_SURROUNDINGS } from '../../src/ui/surroundings.ts';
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
    for (const reserved of [THEME_FONT_ID, DESIGNED_FONT_ID, NAMED_FONT_ID]) assert.equal(ids.includes(reserved), false);
  });

  it('every font a theme names exists, and every such theme exists', () => {
    for (const [themeId, fontId] of Object.entries(THEME_FONTS)) {
      assert.ok(THEMES.some((theme) => theme.id === themeId), `no theme called ${themeId}`);
      assert.ok(FONTS.some((font) => font.id === fontId), `no font called ${fontId}`);
    }
  });

  const chosen = (font: string, themeId: string, fontName = '') => fontInEffect({ font, fontName }, themeId, UNKNOWN_SURROUNDINGS);
  const fromList = (id: string) => FONTS.find((font) => font.id === id);

  it('follows the theme by default, and leaves the design alone for a theme that names no font', () => {
    assert.equal(chosen(THEME_FONT_ID, 'newsprint'), fromList('bookish'));
    assert.equal(chosen(THEME_FONT_ID, 'graphite'), null);
  });

  it('lets an explicit choice win over the theme, including "as designed"', () => {
    assert.equal(chosen('grotesk', 'newsprint'), fromList('grotesk'));
    assert.equal(chosen(DESIGNED_FONT_ID, 'newsprint'), null);
  });

  it('sets everything in the font that was named, with the device’s own behind it', () => {
    const font = chosen(NAMED_FONT_ID, 'newsprint', 'Futura');
    assert.match(font?.text ?? '', /^'Futura', .*sans-serif$/);
    assert.equal(font?.display, font?.text);
    assert.equal(font?.mono, font?.text);
  });

  it('leaves the design alone until a name is given', () => {
    assert.equal(chosen(NAMED_FONT_ID, 'newsprint'), null);
  });

  it('keeps a name inside its quotes, whatever is in it', () => {
    assert.match(chosen(NAMED_FONT_ID, 'graphite', `Fu'tu"ra\\`)?.text ?? '', /^'Futura', /);
  });
});

describe('text sizes', () => {
  it('are five, from small to largest, and one of them is the size everything was drawn at', () => {
    const scales = TEXT_SIZES.map(({ scale }) => scale);
    assert.equal(scales.length, 5);
    assert.deepEqual(scales, [...scales].sort((a, b) => a - b));
    assert.ok(scales.includes(1));
  });
});
