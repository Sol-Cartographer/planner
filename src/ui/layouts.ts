import type { LayoutId } from '../settings.ts';

/** The home-screen designs, as the Look sheet offers them. */
export const LAYOUTS: ReadonlyArray<{ id: LayoutId; name: string; idea: string }> = [
  { id: 'instrument', name: 'Instrument', idea: 'A desk instrument with a glass display and keys that travel.' },
  { id: 'lantern', name: 'Lantern', idea: 'A floating slab whose rim burns down as the timer runs.' },
  { id: 'cove', name: 'Cove', idea: 'A paper boat that crosses to the island while you work.' },
  { id: 'folio', name: 'Folio', idea: 'One typeset page. Its top rule fills with colour as the timer runs.' },
  { id: 'sill', name: 'Sill', idea: 'A dim room with one band of daylight. Only the first step sits in the light.' },
  { id: 'brace', name: 'Brace', idea: 'A printer’s brace gathers the first step and the Start key, and is traced as you work.' },
];
