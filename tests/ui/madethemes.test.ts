import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { contrast, luminance } from '../../src/ui/contrast.ts';
import { isDark, readable, themeFrom, withAccent } from '../../src/ui/madethemes.ts';
import { CONTRAST_RULES, SMALL_TEXT, THEMES, themeById } from '../../src/ui/themes.ts';
import type { ThemeTokens } from '../../src/ui/themes.ts';
import { randomColours } from '../colours.ts';

/** The rules a theme breaks, in words. */
function broken(tokens: ThemeTokens): string[] {
  return CONTRAST_RULES.filter(({ text, on, atLeast }) => contrast(tokens[text], tokens[on]) < atLeast).map(({ text, on }) => `${text} on ${on}`);
}

/** Obsidian's own dark theme. */
const APP = {
  page: '#1C1C1C',
  card: '#282828',
  key: '#333333',
  text: '#DADADA',
  muted: '#B3B3B3',
  accent: '#8A5CF5',
  onAccent: '#FFFFFF',
};

describe('a theme worked out from three colours', () => {
  it('can be read whatever the three are', () => {
    for (const colours of randomColours(500)) assert.deepEqual(broken(themeFrom(colours)), [], JSON.stringify(colours));
  });

  it('keeps the three as they were picked when words can be read on them', () => {
    const { ground, body, accent } = themeFrom({ page: '#E9EEF2', card: '#FFFFFF', accent: '#1B4F9C' });
    assert.deepEqual([ground, body, accent], ['#E9EEF2', '#FFFFFF', '#1B4F9C']);
  });

  it('gives a page way that could not carry the card’s words, and keeps the card', () => {
    const { ground, body } = themeFrom({ page: '#FFFFFF', card: '#101014', accent: '#FF8A3D' });
    assert.equal(body, '#101014');
    assert.ok(luminance(ground) < 0.1);
  });

  it('has keys that can be told from the card, on any card', () => {
    for (const colours of randomColours(500)) {
      const { key, body } = themeFrom(colours);
      assert.ok(contrast(key, body) > 1.1, JSON.stringify(colours));
    }
  });
});

describe('a theme worked out from an app’s', () => {
  it('takes what can be read as it is', () => {
    const { ground, body, key } = themeFrom(APP);
    assert.deepEqual([ground, body, key], [APP.page, APP.card, APP.key]);
  });

  it('can be read whatever the app’s own words are like', () => {
    const words = randomColours(500, 7);
    for (const surfaces of randomColours(500)) {
      const { page: text, card: muted, accent: onAccent } = words.pop() ?? surfaces;
      const app = { ...surfaces, text, muted, onAccent };
      assert.deepEqual(broken(themeFrom(app)), [], JSON.stringify(app));
    }
  });

  it('moves faint words no further than it takes', () => {
    const { muted, body, key } = themeFrom({ ...APP, muted: '#777777' });
    assert.ok(contrast(muted, body) >= SMALL_TEXT);
    assert.ok(contrast(muted, key) < SMALL_TEXT * 1.4);
  });

  it('keeps light words light on an accent they are faint on, and deepens the accent instead', () => {
    const { accent, accentInk } = themeFrom(APP);
    assert.equal(accentInk, '#FFFFFF');
    assert.ok(luminance(accent) < luminance(APP.accent));
  });

  it('draws its own key where the app’s is the colour of the card', () => {
    assert.notEqual(themeFrom({ ...APP, key: APP.card }).key, APP.card);
  });
});

describe('readable', () => {
  it('leans the words the way they read best now, though one surface is on the other side', () => {
    const { ink, ground, body } = readable({ ...themeFrom(APP), ground: '#FFFFFF', ink: '#202020', body: '#1A1A40' });
    assert.ok(luminance(ink) < luminance(ground));
    assert.ok(luminance(ink) < luminance(body));
  });
});

describe('an accent of one’s own', () => {
  it('changes the accent and the words on it, and nothing else', () => {
    for (const { tokens } of THEMES) {
      const { accent, accentInk, ...rest } = withAccent(tokens, '#2F80ED');
      const { accent: _, accentInk: __, ...before } = tokens;
      assert.deepEqual(rest, before);
      assert.equal(accent, '#2F80ED');
      assert.ok(contrast(accentInk, accent) >= SMALL_TEXT);
    }
  });

  it('can be read whatever it is', () => {
    const { tokens } = themeById('graphite');
    for (const { accent } of randomColours(500)) assert.deepEqual(broken(withAccent(tokens, accent)), [], accent);
  });
});

it('a theme is dark when its words are lighter than its card', () => {
  for (const { id, dark, tokens } of THEMES) assert.equal(isDark(tokens), dark, id);
});
