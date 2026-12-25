import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_SETTINGS } from '../../src/settings.ts';
import type { Look } from '../../src/settings.ts';
import { lookAsText, lookFromText } from '../../src/ui/looktext.ts';

const LOOK: Look = {
  ...DEFAULT_SETTINGS.look,
  layout: 'folio',
  theme: 'own',
  darkTheme: 'inkwell',
  accent: '#0A7F5A',
  own: { page: '#E9EEF2', card: '#FFFFFF', accent: '#1B4F9C' },
  shape: 'leaf',
  font: 'named',
  fontName: 'Futura',
};

describe('a look as text', () => {
  it('is one line', () => {
    assert.equal(lookAsText(LOOK).includes('\n'), false);
  });

  it('comes back as it was given', () => {
    const { layout, theme, darkTheme, accent, own, shape, font, fontName } = LOOK;
    assert.deepEqual(lookFromText(lookAsText(LOOK)), { layout, theme, darkTheme, accent, own, shape, font, fontName });
  });

  it('says nothing of the size, the clock or what is on screen, which are the person’s and not the look’s', () => {
    const given = lookFromText(lookAsText({ ...LOOK, size: 1.3, parts: { ...LOOK.parts, energy: false } }));
    assert.deepEqual(Object.keys(given ?? {}).filter((field) => ['size', 'clock', 'parts'].includes(field)), []);
  });
});

describe('a look that was pasted', () => {
  it('is found in the message it came in, with the quotes some apps bend', () => {
    const message = 'Here is mine:\nFocus look {“layout”:“cove”,\n“theme”:“fig”} enjoy';
    assert.deepEqual(lookFromText(message), { layout: 'cove', theme: 'fig' });
  });

  it('is taken only as far as it is known and makes sense', () => {
    const text = JSON.stringify({ layout: 'cove', theme: 'no-such-theme', size: 40, parts: {}, folder: '/etc' });
    assert.deepEqual(lookFromText(text), { layout: 'cove' });
  });

  it('brings no more of a theme of one’s own than its three colours', () => {
    const own = { page: '#111111', card: '#222222', accent: '#333333', note: 'and this' };
    assert.deepEqual(lookFromText(JSON.stringify({ own })), { own: { page: '#111111', card: '#222222', accent: '#333333' } });
  });

  const senseless: Record<string, unknown> = {
    layout: ['nowhere', 1, null],
    theme: ['', 'url(x)', 3],
    darkTheme: ['nowhere', false],
    accent: ['red', '#FFF', '#12345G', '#123456;'],
    own: [null, 'graphite', { page: '#111111', card: '#222222' }, { page: 'red', card: '#222222', accent: '#333333' }],
    shape: ['999px', 0],
    font: ['Futura', {}],
    fontName: [12, 'F'.repeat(61)],
  };
  for (const [field, values] of Object.entries(senseless)) {
    for (const value of values as unknown[]) {
      it(`is no look at all when all it says is ${field} ${JSON.stringify(value)?.slice(0, 40)}`, () => {
        assert.equal(lookFromText(JSON.stringify({ [field]: value })), null);
      });
    }
  }

  for (const text of ['', 'hello', '{}', '{"layout":', 'null', '[1, 2]', '}{']) {
    it(`is no look at all in ${JSON.stringify(text)}`, () => {
      assert.equal(lookFromText(text), null);
    });
  }
});
