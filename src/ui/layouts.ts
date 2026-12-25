import type { LayoutId } from '../settings.ts';
import type { Designer } from './themes.ts';

/** The home-screen designs, as the Look sheet offers them. */
export const LAYOUTS: ReadonlyArray<{ id: LayoutId; name: string; by: Designer; idea: string }> = [
  { id: 'instrument', name: 'Instrument', by: 'Fable', idea: 'A desk instrument with a glass display and keys that travel.' },
  { id: 'lantern', name: 'Lantern', by: 'Neon', idea: 'A floating slab whose rim burns down as the timer runs.' },
  { id: 'cove', name: 'Cove', by: 'Astra', idea: 'A paper boat that crosses to the island while you work.' },
  { id: 'folio', name: 'Folio', by: 'Fable', idea: 'One typeset page. Its top rule fills with colour as the timer runs.' },
  { id: 'sill', name: 'Sill', by: 'Neon', idea: 'A dim room with one band of daylight. Only the first step sits in the light.' },
  { id: 'brace', name: 'Brace', by: 'Astra', idea: 'A printer’s brace gathers the first step and the Start key, and is traced as you work.' },
];
