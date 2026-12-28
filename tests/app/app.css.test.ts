import assert from 'node:assert/strict';
import { it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildSync } from 'esbuild';

it('“Opening…” waits its moment also where motion is reduced, though every other animation is switched off there', () => {
  const entry = fileURLToPath(new URL('../../src/app/app.css', import.meta.url));
  const [built] = buildSync({ entryPoints: [entry], bundle: true, minify: true, write: false, target: 'safari16.4' }).outputFiles;
  assert.match(built?.text ?? '', /\.focus-loading\{animation:[^}]+!important\}/);
});
