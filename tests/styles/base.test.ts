import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { contrast, mix } from '../../src/ui/contrast.ts';
import { themeFrom } from '../../src/ui/madethemes.ts';
import { MAIN_TEXT, SMALL_TEXT, THEMES, themeStyle } from '../../src/ui/themes.ts';
import type { ThemeTokens } from '../../src/ui/themes.ts';
import { randomColours } from '../colours.ts';

/**
 * `base.css` derives shades from a theme's colours, and text is written on some of them. A theme is held to
 * its contrast rules on its own colours only, so these tests hold the derived shades to the same bar, in
 * every theme of the list and in many that are worked out from colours nobody would put together.
 */

const stylesheet = readFileSync(new URL('../../src/styles/base.css', import.meta.url), 'utf8');

const EVERY_THEME = [
  ...THEMES.map(({ id, tokens }) => ({ id, tokens })),
  ...randomColours(200).map((colours) => ({ id: JSON.stringify(colours), tokens: themeFrom(colours) })),
];

/** One side of a mix: a theme's colour by its name in the stylesheet, or a plain one such as `#fff`. */
function resolve(part: string, tokens: ThemeTokens): string {
  const named = /^var\((--[a-z-]+)\)$/.exec(part);
  return themeStyle(tokens)[named?.[1] ?? ''] ?? `#${[...part.slice(1)].map((digit) => digit + digit).join('')}`;
}

/** The colour a derived shade comes to in one theme, read from its `color-mix` in the stylesheet. */
function shade(name: string, tokens: ThemeTokens): string {
  const found = new RegExp(`--${name}: color-mix\\(in srgb, (var\\(--[a-z-]+\\)) (\\d+)%, (#[0-9a-f]+|var\\(--[a-z-]+\\))\\);`).exec(stylesheet);
  assert.ok(found, `base.css no longer defines --${name} as a mix of two colours`);
  const [, first = '', share = '', second = ''] = found;
  return mix(resolve(second, tokens), resolve(first, tokens), Number(share) / 100);
}

/** Every theme in which the text falls short on the surface, with its ratio, for a message that says where to look. */
function tooFaint(text: (tokens: ThemeTokens) => string, surface: (tokens: ThemeTokens) => string, atLeast: number): string[] {
  return EVERY_THEME.map(({ id, tokens }) => ({ id, ratio: contrast(text(tokens), surface(tokens)) }))
    .filter(({ ratio }) => ratio < atLeast)
    .map(({ id, ratio }) => `${id} ${ratio.toFixed(2)}`);
}

describe('derived shades that text is written on', () => {
  it('the lit top of an accent key keeps the accent’s ink readable', () => {
    assert.deepEqual(tooFaint((t) => t.accentInk, (t) => shade('accent-top', t), SMALL_TEXT), []);
  });

  it('the lit top of a key keeps ink readable, and the firmer muted made for it', () => {
    assert.deepEqual(tooFaint((t) => t.ink, (t) => shade('key-top', t), MAIN_TEXT), []);
    assert.deepEqual(tooFaint((t) => shade('muted-on-key', t), (t) => shade('key-top', t), SMALL_TEXT), []);
    assert.deepEqual(tooFaint((t) => shade('muted-on-key', t), (t) => t.key, SMALL_TEXT), []);
  });

  it('darkened glass keeps the glass text readable, a placeholder included', () => {
    assert.deepEqual(tooFaint((t) => t.glassInk, (t) => shade('glass-low', t), MAIN_TEXT), []);
    assert.deepEqual(tooFaint((t) => t.glassMuted, (t) => shade('glass-low', t), SMALL_TEXT), []);
  });

  it('the two ends of a sheet’s body keep ink and muted readable', () => {
    for (const end of ['body-top', 'body-low']) {
      assert.deepEqual(tooFaint((t) => t.ink, (t) => shade(end, t), MAIN_TEXT), []);
      assert.deepEqual(tooFaint((t) => t.muted, (t) => shade(end, t), SMALL_TEXT), []);
    }
  });
});
