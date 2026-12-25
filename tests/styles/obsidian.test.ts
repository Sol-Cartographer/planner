import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildSync } from 'esbuild';

/** How Obsidian's own stylesheet (1.16.2) names a field that is pointed at, pressed or typed in. It does so for every type. */
const OBSIDIANS = ['input[type=text]:hover', 'input[type=date]:active', 'input[type=text]:focus', 'textarea:focus-visible'];

/** Every selector of the stylesheet as it is installed, with what its rule says. */
function builtRules(): { selector: string; says: string }[] {
  const entry = fileURLToPath(new URL('../../src/styles/index.css', import.meta.url));
  const [built] = buildSync({ entryPoints: [entry], bundle: true, minify: true, write: false, target: 'chrome111' }).outputFiles;
  const rules = [...(built?.text ?? '').matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules.flatMap(([, selectors = '', says = '']) => selectors.split(',').map((selector) => ({ selector, says })));
}

/** How many classes, attributes and states a selector names. The one with more of them wins, whatever else is in it. */
const weight = (selector: string) => selector.match(/\.[\w-]+|\[[^\]]+\]|(?<!:):[\w-]+/g)?.length ?? 0;

it('every rule for the surface of a field is stronger than what Obsidian says of it in any state', () => {
  const surfaces = builtRules().filter(({ selector, says }) => selector.endsWith('.focus-input') && /background|box-shadow/.test(says));
  const theirs = Math.max(...OBSIDIANS.map(weight));
  assert.ok(surfaces.length > 1);
  assert.deepEqual(surfaces.filter(({ selector }) => weight(selector) <= theirs), []);
});
