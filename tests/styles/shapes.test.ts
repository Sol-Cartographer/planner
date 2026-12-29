import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

import { SHAPES, shapeStyle } from '../../src/ui/shapes.ts';
import type { Shape } from '../../src/ui/shapes.ts';

/** The corners that no chosen shape changes, each with its reason. */
const STAY = new Map([
  ['.focus-brand__lamp', 'a lamp is round'],
  ['.focus-energy__lamp', 'a lamp is round'],
  ['.day__mark', 'a dot on a day that has something in it'],
  ['.sill__drop', 'a piece of timber that falls'],
  [".sill__drop[data-kind='stone']", 'a stone is round'],
  ['.look__swatch > span', 'a stripe in the picture of a theme, already as sharp as Square'],
  ['.folio .focus-actions > .focus-key', 'words between hairlines, which a corner would bend'],
  ['&:has(> .focus-sheet) > .focus-problem', 'a strip from edge to edge of the pane'],
  ['.day__open', 'it fills its block, whose corners it takes over'],
]);

const folder = new URL('../../src/styles/', import.meta.url);
const stylesheets = [...readdirSync(folder).map((name) => new URL(name, folder)), new URL('../../src/app/app.css', import.meta.url)];

/** Every corner a stylesheet sets: the selector right above it, as it is written there, and its value. */
function cornersIn(stylesheet: URL): { selector: string; value: string }[] {
  const css = readFileSync(stylesheet, 'utf8').replace(/\/\*.*?\*\//gs, '');
  const around: string[] = [];
  const corners: { selector: string; value: string }[] = [];
  for (const [, text = '', end] of css.matchAll(/([^{};]*)([{};])/g)) {
    const corner = /^(?:border(?:-[a-z]+)*-radius|rx|ry):(.*)$/s.exec(text.trim());
    if (corner) corners.push({ selector: around.at(-1) ?? '', value: (corner[1] ?? '').trim() });
    if (end === '{') around.push(text.trim().replace(/\s+/g, ' '));
    if (end === '}') around.pop();
  }
  return corners;
}

const corners = stylesheets.flatMap(cornersIn);
const follows = (value: string) => /var\(--(shape-[a-z]+|day-pocket)\b/.test(value);

describe('the corners in the stylesheets', () => {
  it('follow the chosen shape, but for those that are on the list', () => {
    assert.deepEqual(corners.filter(({ selector, value }) => !follows(value) && !STAY.has(selector)), []);
  });

  it('are on the list only while they are in a stylesheet and do not follow', () => {
    const staying = new Set(corners.filter(({ value }) => !follows(value)).map(({ selector }) => selector));
    assert.deepEqual([...STAY.keys()].filter((selector) => !staying.has(selector)), []);
  });

  it('name only values that a shape sets', () => {
    const [shape] = SHAPES as [Shape];
    const named = corners.flatMap(({ value }) => [...value.matchAll(/--shape-[a-z]+/g)].map(([name]) => name));
    assert.deepEqual([...new Set(named)].sort(), Object.keys(shapeStyle(shape)).sort());
  });
});

/** The four corners of a value, each as wide and as high as it is written. */
function fourCorners(value: string): number[] {
  return value.split('/').flatMap((side) => {
    const [first = 0, second = first, third = first, fourth = second] = side.split(' ').filter(Boolean).map(parseFloat);
    return [first, second, third, fourth];
  });
}

describe('a shape', () => {
  // A pill's key is as round as it is tall, and a cushion's in proportion to it, so neither can be told from its value.
  const measured = SHAPES.filter(({ id }) => id !== 'pill' && id !== 'cushion');

  for (const { name, key, well, box, panel } of measured) {
    it(`${name}: has no key with a corner rounder than the well, the box or the panel it lies in`, () => {
      const wells = fourCorners(well);
      const boxes = fourCorners(box);
      fourCorners(key).forEach((corner, at) => assert.ok(corner <= (wells[at] ?? 0), `corner ${at} of ${key} in ${well}`));
      assert.ok(Math.max(...fourCorners(key)) <= Math.min(...boxes));
      assert.ok(Math.max(...wells, ...boxes) <= parseFloat(panel));
    });
  }
});
