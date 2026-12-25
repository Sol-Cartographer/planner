import type { OwnColours } from '../src/settings.ts';
import { seededRandom } from './random.ts';

/** Colours nobody would put together, three at a time. */
export function randomColours(count: number, seed = 6): OwnColours[] {
  const random = seededRandom(seed);
  const colour = () => `#${Math.floor(random() * 0x1000000).toString(16).padStart(6, '0').toUpperCase()}`;
  return Array.from({ length: count }, () => ({ page: colour(), card: colour(), accent: colour() }));
}
