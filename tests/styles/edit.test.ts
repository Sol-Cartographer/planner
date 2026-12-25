import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const read = (name: string) => readFileSync(new URL(`../../src/styles/${name}.css`, import.meta.url), 'utf8');

/** All the pixels in the first declaration of this property inside these braces. */
function pixels(stylesheet: string, selector: string, property: string): number[] {
  const block = stylesheet.slice(stylesheet.indexOf(`${selector} {`));
  const [, value = ''] = new RegExp(`[ ;]${property}: ([^;]*);`).exec(block.slice(0, block.indexOf('}'))) ?? [];
  return [...value.matchAll(/(\d+)px/g)].map(([, length]) => Number(length));
}

it('what gets the keyboard in the pencil is scrolled to clear of its title and of the bar with Done, with the ring around it', () => {
  const [edit, base, sheet] = [read('edit'), read('base'), read('sheet')];
  const [above = NaN, , under = NaN] = pixels(edit, '.focus-edit__foot', 'padding');
  const [key = NaN] = pixels(base, '.focus-key', 'min-height');
  const [travel = NaN] = pixels(base, '.focus', '--travel');
  const [pad = NaN] = pixels(sheet, '.focus-sheet__panel', '--sheet-pad');
  const [skirt = NaN] = pixels(sheet, '.focus-sheet__panel', '--sheet-head-skirt');
  const [title = NaN] = pixels(sheet, '.focus-sheet__title', 'font');
  const [ring = NaN, away = NaN] = ['outline', 'outline-offset'].flatMap((property) => pixels(base, 'input:focus-visible', property));

  const foot = above + key + travel + under;
  // The title takes two lines at most, a quarter taller than its letters.
  const head = pad + 2 * 1.25 * title + skirt;
  const [kept = 0] = pixels(edit, '.focus-sheet__panel:has(.focus-edit__foot)', 'scroll-padding-block');
  assert.ok(kept >= Math.max(foot, head) + ring + away, `${kept} px are kept free, of ${foot} at the foot and ${head} at the head`);
});
