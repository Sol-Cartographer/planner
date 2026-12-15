import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { contrast } from '../../src/ui/contrast.ts';
import { THEMES } from '../../src/ui/themes.ts';
import type { ThemeTokens } from '../../src/ui/themes.ts';

/**
 * `base.css` derives shades from a theme's colours, and text is written on
 * some of them. A theme is held to its contrast rules on its own colours only,
 * so these tests hold the derived shades to the same bar, in every theme.
 */

const BODY_TEXT = 4.5;
const MAIN_TEXT = 7;

const stylesheet = readFileSync(new URL('../../src/styles/base.css', import.meta.url), 'utf8');

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const full = hex.length === 4 ? `#${[...hex.slice(1)].map((digit) => digit + digit).join('')}` : hex;
  return [1, 3, 5].map((start) => Number.parseInt(full.slice(start, start + 2), 16)) as Rgb;
}

function toHex(colour: Rgb): string {
  return `#${colour.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** `--glass-muted` is the theme's `glassMuted`. */
function tokenOf(property: string): keyof ThemeTokens {
  return property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()) as keyof ThemeTokens;
}

/** One side of a mix: a plain colour, or one of the theme's own. */
function resolve(part: string, tokens: ThemeTokens): Rgb {
  const named = /^var\(--([a-z-]+)\)$/.exec(part);
  return toRgb(named ? tokens[tokenOf(named[1] ?? '')] : part);
}

/** The colour a derived shade comes to in one theme, read from its `color-mix` in the stylesheet. */
function shade(name: string, tokens: ThemeTokens): string {
  const mix = new RegExp(`--${name}: color-mix\\(in srgb, (var\\(--[a-z-]+\\)) (\\d+)%, (#[0-9a-f]+|var\\(--[a-z-]+\\))\\);`).exec(stylesheet);
  assert.ok(mix, `base.css no longer defines --${name} as a mix of two colours`);
  const [, first = '', share = '', second = ''] = mix;
  const from = resolve(first, tokens);
  const to = resolve(second, tokens);
  const weight = Number(share) / 100;
  return toHex(from.map((channel, index) => channel * weight + (to[index] ?? 0) * (1 - weight)) as Rgb);
}

/** Every theme in which the text falls short on the surface, with its ratio, for a message that says where to look. */
function tooFaint(text: (tokens: ThemeTokens) => string, surface: (tokens: ThemeTokens) => string, atLeast: number): string[] {
  return THEMES.map((theme) => ({ id: theme.id, ratio: contrast(text(theme.tokens), surface(theme.tokens)) }))
    .filter(({ ratio }) => ratio < atLeast)
    .map(({ id, ratio }) => `${id} ${ratio.toFixed(2)}`);
}

describe('derived shades that text is written on', () => {
  it('the lit top of an accent key keeps the accent’s ink readable', () => {
    assert.deepEqual(tooFaint((t) => t.accentInk, (t) => shade('accent-top', t), BODY_TEXT), []);
  });

  it('the lit top of a key keeps ink readable, and the firmer muted made for it', () => {
    assert.deepEqual(tooFaint((t) => t.ink, (t) => shade('key-top', t), MAIN_TEXT), []);
    assert.deepEqual(tooFaint((t) => shade('muted-on-key', t), (t) => shade('key-top', t), BODY_TEXT), []);
    assert.deepEqual(tooFaint((t) => shade('muted-on-key', t), (t) => t.key, BODY_TEXT), []);
  });

  it('darkened glass keeps the glass text readable, a placeholder included', () => {
    assert.deepEqual(tooFaint((t) => t.glassInk, (t) => shade('glass-low', t), MAIN_TEXT), []);
    assert.deepEqual(tooFaint((t) => t.glassMuted, (t) => shade('glass-low', t), BODY_TEXT), []);
  });

  it('the two ends of a sheet’s body keep ink and muted readable', () => {
    for (const end of ['body-top', 'body-low']) {
      assert.deepEqual(tooFaint((t) => t.ink, (t) => shade(end, t), MAIN_TEXT), []);
      assert.deepEqual(tooFaint((t) => t.muted, (t) => shade(end, t), BODY_TEXT), []);
    }
  });
});
