/**
 * Writes the shortcut “Focus rings” into build/shortcut. It is not signed yet, and a phone takes only a signed one.
 *
 *   npm run shortcut
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { propertyList } from './plist.ts';
import { shortcut } from './shortcut.ts';

const folder = resolve(import.meta.dirname, '../../build/shortcut');
const file = join(folder, 'Focus rings.shortcut');
mkdirSync(folder, { recursive: true });
writeFileSync(file, propertyList(shortcut));
console.log(`Written: ${file}`);
