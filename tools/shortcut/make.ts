/**
 * Writes the shortcuts into build/shortcut. They are not signed yet, and a phone takes only a signed one.
 *
 *   npm run shortcut
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { propertyList } from './plist.ts';
import { pause, rings } from './shortcut.ts';

const folder = resolve(import.meta.dirname, '../../build/shortcut');
mkdirSync(folder, { recursive: true });
for (const [name, shortcut] of Object.entries({ 'Focus rings': rings, 'Focus pause': pause })) {
  const file = join(folder, `${name}.shortcut`);
  writeFileSync(file, propertyList(shortcut));
  console.log(`Written: ${file}`);
}
