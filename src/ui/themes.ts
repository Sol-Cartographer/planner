/**
 * Colour themes.
 *
 * A theme is eleven colours and nothing else. Highlights, side walls and
 * shadows are derived from them in CSS, so every theme gets the same depth
 * without having to describe it. `tests/ui/themes.test.ts` holds each one to
 * the contrast rules in `CONTRAST_RULES`.
 */

export interface ThemeTokens {
  /** Behind everything. The designs write on it directly, in ink and muted. */
  ground: string;
  /** The main surface. */
  body: string;
  /** Recessed areas. */
  well: string;
  /** Raised buttons. */
  key: string;
  /** Text on body, key, well and ground. */
  ink: string;
  /** Secondary text on body, well, key and ground. */
  muted: string;
  /** The display surface. */
  glass: string;
  glassInk: string;
  glassMuted: string;
  accent: string;
  /** Text on accent. */
  accentInk: string;
}

export type Designer = 'Fable' | 'Neon' | 'Astra';

export interface Theme {
  id: string;
  name: string;
  mood: string;
  by: Designer;
  dark: boolean;
  tokens: ThemeTokens;
}

/** The colours that words are written in. */
export type WordColour = 'ink' | 'muted' | 'glassInk' | 'glassMuted' | 'accentInk';

/** The contrast that the main words need, and that every other word needs. */
export const MAIN_TEXT = 7;
export const SMALL_TEXT = 4.5;

/** Each rule: this text colour on this surface needs at least this contrast ratio. */
export const CONTRAST_RULES: ReadonlyArray<{ text: WordColour; on: keyof ThemeTokens; atLeast: number }> = [
  { text: 'ink', on: 'body', atLeast: MAIN_TEXT },
  { text: 'ink', on: 'key', atLeast: MAIN_TEXT },
  { text: 'ink', on: 'well', atLeast: MAIN_TEXT },
  { text: 'ink', on: 'ground', atLeast: MAIN_TEXT },
  { text: 'muted', on: 'body', atLeast: SMALL_TEXT },
  { text: 'muted', on: 'well', atLeast: SMALL_TEXT },
  { text: 'muted', on: 'key', atLeast: SMALL_TEXT },
  { text: 'muted', on: 'ground', atLeast: SMALL_TEXT },
  { text: 'glassInk', on: 'glass', atLeast: MAIN_TEXT },
  { text: 'glassMuted', on: 'glass', atLeast: SMALL_TEXT },
  { text: 'accentInk', on: 'accent', atLeast: SMALL_TEXT },
];

const theme = (
  id: string,
  name: string,
  by: Designer,
  dark: boolean,
  mood: string,
  tokens: ThemeTokens,
): Theme => ({ id, name, by, dark, mood, tokens });

export const THEMES: readonly Theme[] = [
  theme('graphite', 'Graphite', 'Fable', true, 'Anodised metal, one orange key', {
    ground: '#0B0C0D', body: '#26282B', well: '#1A1C1E', key: '#34373B', ink: '#F2F3F4', muted: '#A9AFB6',
    glass: '#0A0B0C', glassInk: '#EDF1F4', glassMuted: '#98A1AB', accent: '#FF8A3D', accentInk: '#1F1305',
  }),
  theme('onyx', 'Onyx', 'Fable', true, 'True black, lime signal', {
    ground: '#000000', body: '#121212', well: '#0A0A0A', key: '#1E1E1E', ink: '#F5F5F5', muted: '#A3A3A3',
    glass: '#050505', glassInk: '#F2F2F2', glassMuted: '#9C9C9C', accent: '#C6F432', accentInk: '#141A00',
  }),
  theme('carbon', 'Carbon', 'Fable', true, 'Greyscale only, white key', {
    ground: '#0A0A0A', body: '#1A1A1A', well: '#111111', key: '#262626', ink: '#FAFAFA', muted: '#A8A8A8',
    glass: '#0D0D0D', glassInk: '#F5F5F5', glassMuted: '#9E9E9E', accent: '#FFFFFF', accentInk: '#0A0A0A',
  }),
  theme('cobalt', 'Cobalt', 'Fable', true, 'Deep navy with a gold key', {
    ground: '#05070F', body: '#111936', well: '#0B1126', key: '#1C2750', ink: '#EEF2FF', muted: '#A5B1DA',
    glass: '#070B1C', glassInk: '#EAF0FF', glassMuted: '#98A6D4', accent: '#FFC857', accentInk: '#2B1D00',
  }),
  theme('oxblood', 'Oxblood', 'Fable', true, 'Dark wine leather and brass', {
    ground: '#0D0607', body: '#2A1215', well: '#1C0B0D', key: '#3A1A1E', ink: '#FBEFEF', muted: '#D1A9AC',
    glass: '#120607', glassInk: '#FFF1F0', glassMuted: '#C9A0A2', accent: '#F2C14E', accentInk: '#2A1C00',
  }),
  theme('terminal', 'Terminal', 'Fable', true, 'Phosphor green on black', {
    ground: '#020503', body: '#0C140E', well: '#070D09', key: '#14201A', ink: '#D8FFE3', muted: '#86B897',
    glass: '#030805', glassInk: '#B9FFCB', glassMuted: '#6FA883', accent: '#39FF88', accentInk: '#00220F',
  }),
  theme('ember', 'Ember', 'Neon', true, 'Warm basalt hearth and amber glass', {
    ground: '#0C0B0A', body: '#171513', well: '#100E0D', key: '#24201C', ink: '#F4EFE8', muted: '#A89E92',
    glass: '#1C1916', glassInk: '#FAF5EE', glassMuted: '#B2A79A', accent: '#E8923A', accentInk: '#140E08',
  }),
  theme('abyss', 'Abyss', 'Neon', true, 'Deep-sea slate and bioluminescent teal', {
    ground: '#070B0E', body: '#10171D', well: '#0A1015', key: '#1A252E', ink: '#EBF4F8', muted: '#8EA6B8',
    glass: '#131D25', glassInk: '#F2FAFD', glassMuted: '#98B1C4', accent: '#3BD4C6', accentInk: '#06181A',
  }),
  theme('velvet', 'Velvet', 'Neon', true, 'Nocturnal aubergine and soft orchid glow', {
    ground: '#0B090F', body: '#16121D', well: '#0F0C15', key: '#231D2E', ink: '#F2EEF8', muted: '#A498B8',
    glass: '#1B1624', glassInk: '#F7F4FC', glassMuted: '#B0A4C4', accent: '#C98BF5', accentInk: '#140B1C',
  }),
  theme('sounding', 'Sounding', 'Astra', true, 'Midnight Atlantic', {
    ground: '#080F19', body: '#142333', well: '#0D1927', key: '#22364A', ink: '#F0F7FF', muted: '#A7BDD2',
    glass: '#102C42', glassInk: '#EFFBFF', glassMuted: '#A3C9DD', accent: '#79D9F2', accentInk: '#092535',
  }),
  theme('fig', 'Fig', 'Astra', true, 'Velvet plum', {
    ground: '#130D19', body: '#271C30', well: '#1B1223', key: '#392942', ink: '#FFF2FC', muted: '#CBB1D2',
    glass: '#301C36', glassInk: '#FFF0F9', glassMuted: '#DAB5D1', accent: '#FFA7B2', accentInk: '#351522',
  }),
  theme('canopy', 'Canopy', 'Astra', true, 'Rain-dark cedar', {
    ground: '#071410', body: '#132922', well: '#0B1C17', key: '#233D33', ink: '#F1FCF3', muted: '#ABC8B8',
    glass: '#10352E', glassInk: '#EDFFF6', glassMuted: '#A7D4C4', accent: '#C5EA91', accentInk: '#172C15',
  }),
  theme('putty', 'Putty', 'Fable', false, 'Warm desk instrument, dark glass', {
    ground: '#CAC6BD', body: '#EAE6DD', well: '#D3CEC3', key: '#FBFAF6', ink: '#1C1B19', muted: '#55514A',
    glass: '#121417', glassInk: '#EEF1F4', glassMuted: '#9AA3AD', accent: '#F36F21', accentInk: '#1F1305',
  }),
  theme('bone', 'Bone', 'Fable', false, 'Paper white with ink blue', {
    ground: '#CFCBC2', body: '#F4F1EA', well: '#E3DED3', key: '#FFFFFF', ink: '#14161A', muted: '#4E5158',
    glass: '#1B2230', glassInk: '#EEF2F8', glassMuted: '#9BA6B8', accent: '#2F5BFF', accentInk: '#FFFFFF',
  }),
  theme('alabaster', 'Alabaster', 'Neon', false, 'Gallery porcelain and a terracotta seal', {
    ground: '#EAE6DF', body: '#F6F3EE', well: '#E2DDD4', key: '#FDFBF8', ink: '#181614', muted: '#524C44',
    glass: '#FCFBF8', glassInk: '#141210', glassMuted: '#544E46', accent: '#A83D22', accentInk: '#FFFBF7',
  }),
  theme('porcelain', 'Porcelain', 'Astra', false, 'Sunlit coast', {
    ground: '#E4E8EA', body: '#FAF9F5', well: '#E4E9E8', key: '#FFFFFF', ink: '#172D36', muted: '#465F68',
    glass: '#D0E7EC', glassInk: '#102F3B', glassMuted: '#385B67', accent: '#185D79', accentInk: '#FFFFFF',
  }),
  // --- Made for the three from-scratch designs (Folio, and the two that follow) ---------------
  theme('newsprint', 'Newsprint', 'Fable', false, 'Folio: warm paper and one vermilion bar', {
    ground: '#F7F4EC', body: '#F7F4EC', well: '#EDE9DE', key: '#FFFFFF', ink: '#1A1A18', muted: '#5C5850',
    glass: '#1A1A18', glassInk: '#F7F4EC', glassMuted: '#B5B0A4', accent: '#C8321E', accentInk: '#FFFFFF',
  }),
  theme('inkwell', 'Inkwell', 'Fable', true, 'Folio: black page, cream type, a yellow bar', {
    ground: '#111113', body: '#111113', well: '#1B1B1F', key: '#232329', ink: '#F3F1EA', muted: '#A6A39A',
    glass: '#F3F1EA', glassInk: '#111113', glassMuted: '#55534C', accent: '#F5C542', accentInk: '#1B1400',
  }),
  theme('harbour', 'Harbour', 'Fable', true, 'Folio: slate blue at dusk with a coral bar', {
    ground: '#17202B', body: '#17202B', well: '#1F2A37', key: '#283545', ink: '#E9EFF6', muted: '#9FB0C3',
    glass: '#0F161E', glassInk: '#E9EFF6', glassMuted: '#94A6BA', accent: '#FF8A70', accentInk: '#2A0E06',
  }),
  theme('morning', 'Morning', 'Neon', false, 'Sill: sunlit plaster', {
    ground: '#ECE8E0', body: '#FAF7F1', well: '#E4DFD5', key: '#F3EFE7', ink: '#1F1D1A', muted: '#575148',
    glass: '#F2E4C8', glassInk: '#241B0E', glassMuted: '#5C492B', accent: '#A84A24', accentInk: '#FFFBF5',
  }),
  theme('rain', 'Rain', 'Neon', false, 'Sill: overcast window', {
    ground: '#DCE2E6', body: '#EEF2F4', well: '#D3DBE0', key: '#E4EAEE', ink: '#182229', muted: '#44545F',
    glass: '#CBDCE4', glassInk: '#11232E', glassMuted: '#36505F', accent: '#285E6B', accentInk: '#F5FAFA',
  }),
  theme('hearth', 'Hearth', 'Neon', true, 'Sill: lamplit dusk', {
    ground: '#161412', body: '#23201C', well: '#1B1815', key: '#2A2621', ink: '#F2ECE2', muted: '#B2A89B',
    glass: '#342A1E', glassInk: '#FBF2E3', glassMuted: '#C9B597', accent: '#E09850', accentInk: '#1A130B',
  }),
  theme('quince', 'Quince', 'Astra', false, 'Brace: warm bookcloth', {
    ground: '#E9E2D4', body: '#FFFAEF', well: '#EFE8DA', key: '#F4EDDF', ink: '#29251F', muted: '#655B50',
    glass: '#F6EEDC', glassInk: '#29251F', glassMuted: '#655B50', accent: '#914321', accentInk: '#FFF9EE',
  }),
  theme('estuary', 'Estuary', 'Astra', false, 'Brace: cool morning light', {
    ground: '#DCE7E7', body: '#F7FBFA', well: '#E2EEEC', key: '#EBF3F2', ink: '#172F33', muted: '#486164',
    glass: '#EAF5F3', glassInk: '#172F33', glassMuted: '#486164', accent: '#14645F', accentInk: '#F7FFFC',
  }),
  theme('mulberry', 'Mulberry', 'Astra', true, 'Brace: lamplight after dark', {
    ground: '#17141C', body: '#231F29', well: '#302A38', key: '#393240', ink: '#FAF1ED', muted: '#C6B8C9',
    glass: '#19161F', glassInk: '#FAF1ED', glassMuted: '#C6B8C9', accent: '#E8B1BB', accentInk: '#321D2A',
  }),
];

export const DEFAULT_THEME_ID = 'graphite';

/** Two choices that are not in the list: the colours around Focus, and the person's own. Both are worked out in `madethemes.ts`. */
export const MATCH_THEME_ID = 'match';
export const OWN_THEME_ID = 'own';

/** The two that stand in wherever one is needed for the light or the dark and the person chose none. */
export const LIGHT_THEME_ID = 'alabaster';
export const DARK_THEME_ID = 'graphite';

/** The theme with this id, or the default when a saved id no longer exists. */
export function themeById(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? (THEMES.find((t) => t.id === DEFAULT_THEME_ID) as Theme);
}

/** A theme's colours as CSS custom properties, for the root element's `style`. */
export function themeStyle(tokens: ThemeTokens): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [token, colour] of Object.entries(tokens)) {
    style[`--${token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] = colour;
  }
  return style;
}
