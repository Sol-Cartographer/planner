import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { themeById, themeStyle } from '../src/ui/themes.ts';

const page = readFileSync(new URL('../docs/theming.md', import.meta.url), 'utf8');

test('the theming page lists exactly the colours a theme sets', () => {
  const listed = [...page.matchAll(/^\| `(--[a-z-]+)` \|/gm)].map(([, name]) => name);
  assert.deepEqual(listed, Object.keys(themeStyle(themeById('graphite').tokens)));
});
