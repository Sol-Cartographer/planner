import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import type { Look } from '../../src/settings.ts';
import { appearance } from '../../src/ui/appearance.ts';
import type { Surroundings } from '../../src/ui/surroundings.ts';
import { themeById, themeStyle } from '../../src/ui/themes.ts';

const LIGHT: Surroundings = { dark: false, theme: null };
const DARK: Surroundings = { dark: true, theme: null };

/** Obsidian in its own dark theme. */
const OBSIDIAN: Surroundings = {
  dark: true,
  theme: {
    page: '#1C1C1C',
    card: '#282828',
    key: '#333333',
    border: '#3A3A3A',
    text: '#EEEEEE',
    muted: '#BBBBBB',
    accent: '#7046C8',
    onAccent: '#FFFFFF',
    interfaceFont: 'Inter, sans-serif',
    textFont: 'Literata, serif',
    monospaceFont: 'Menlo, monospace',
  },
};

const drawn = (look: Partial<Look>, around = DARK) => appearance({ ...DEFAULT_SETTINGS.look, ...look }, around);
const style = (look: Partial<Look>, around = DARK) => drawn(look, around).style as Record<string, string>;
const coloursOf = (themeId: string) => themeStyle(themeById(themeId).tokens);

function assertWears(actual: Record<string, unknown>, themeId: string) {
  for (const [name, colour] of Object.entries(coloursOf(themeId))) assert.equal(actual[name], colour, name);
}

describe('the default look', () => {
  it('names nothing on the root but its design and its colours', () => {
    const { attributes, style: styled } = drawn({});
    assert.deepEqual(attributes, { 'data-layout': 'instrument', 'data-dark': true, 'data-shape': undefined, 'data-font': undefined, 'data-size': undefined });
    assert.deepEqual(styled, coloursOf('graphite'));
  });
});

describe('a chosen shape', () => {
  it('sets every corner the stylesheets read', () => {
    const styled = style({ shape: 'square' });
    const names = ['--shape-key', '--shape-well', '--shape-mark', '--shape-box', '--shape-panel'];
    assert.deepEqual(names.map((name) => styled[name]), ['3px', '5px', '1px', '3px', '6px']);
  });
});

describe('light and dark', () => {
  it('leaves one theme alone, whatever is around it', () => {
    assertWears(style({ theme: 'bone' }, LIGHT), 'bone');
    assertWears(style({ theme: 'bone' }, DARK), 'bone');
  });

  it('changes a pair with what is around it, even one with its light and dark turned round', () => {
    const pair = { theme: 'onyx', darkTheme: 'bone' };
    assertWears(style(pair, LIGHT), 'onyx');
    assertWears(style(pair, DARK), 'bone');
    assert.equal(drawn(pair, DARK).attributes['data-dark'], false);
  });
});

describe('matching what is around Focus', () => {
  it('takes the page, the card, the text, the border and the accent of an app’s theme', () => {
    const matched = style({ theme: 'match' }, OBSIDIAN);
    const names = ['--ground', '--body', '--ink', '--rule', '--accent'];
    assert.deepEqual(names.map((name) => matched[name]), ['#1C1C1C', '#282828', '#EEEEEE', '#3A3A3A', '#7046C8']);
  });

  it('takes its fonts: the one of the app for reading, the one of the notes for titles', () => {
    const matched = style({ theme: 'match' }, OBSIDIAN);
    const names = ['--font-ui', '--font-display', '--font-mono'];
    assert.deepEqual(names.map((name) => matched[name]), ['Inter, sans-serif', 'Literata, serif', 'Menlo, monospace']);
  });

  it('keeps a font the person chose', () => {
    assert.match(style({ theme: 'match', font: 'named', fontName: 'Futura' }, OBSIDIAN)['--font-ui'] ?? '', /^'Futura'/);
  });

  it('wears one of Focus’s own where there is no app theme, light or dark as the device is', () => {
    assertWears(style({ theme: 'match' }, LIGHT), 'alabaster');
    assertWears(style({ theme: 'match' }, DARK), 'graphite');
  });
});

describe('a theme of one’s own', () => {
  it('is made from its three colours', () => {
    const own = style({ theme: 'own', own: { page: '#E9EEF2', card: '#FFFFFF', accent: '#1B4F9C' } });
    assert.deepEqual([own['--ground'], own['--body'], own['--accent']], ['#E9EEF2', '#FFFFFF', '#1B4F9C']);
  });

  it('that was never made is the default theme', () => {
    assertWears(style({ theme: 'own' }), 'graphite');
  });
});

describe('an accent of one’s own', () => {
  it('goes over any theme, and leaves the rest of it', () => {
    const { '--accent': accent, '--accent-ink': _, ...rest } = style({ theme: 'bone', accent: '#0A5F45' });
    const { '--accent': __, '--accent-ink': ___, ...before } = coloursOf('bone');
    assert.equal(accent, '#0A5F45');
    assert.deepEqual(rest, before);
  });
});

describe('text size', () => {
  it('is named only when it is not the size everything was drawn at', () => {
    const { attributes, style: styled } = drawn({ size: 1.2 });
    assert.equal(attributes['data-size'], 1.2);
    assert.equal((styled as Record<string, unknown>)['--size'], 1.2);
  });
});
