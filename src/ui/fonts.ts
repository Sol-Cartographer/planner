import type { Designer } from './themes.ts';

/**
 * Fonts.
 *
 * Every font here ships with macOS and iOS, so the plugin never downloads
 * one. A font is three stacks: one for reading, one for titles, one for
 * numbers and small capitals. Each theme can name the font it was drawn with;
 * choosing a theme switches to that font, and the Look sheet can override it.
 */
export interface Font {
  id: string;
  name: string;
  by: Designer;
  /** Body text and buttons. */
  text: string;
  /** Titles. */
  display: string;
  /** The countdown, legends and other small capitals. */
  mono: string;
}

/** Follows whichever font the chosen theme names. */
export const THEME_FONT_ID = 'theme';

/** Leaves every design's own type as its designer set it. */
export const DESIGNED_FONT_ID = 'designed';

const SANS_FALLBACK = '-apple-system, BlinkMacSystemFont, system-ui, sans-serif';
const SERIF_FALLBACK = "ui-serif, 'New York', Georgia, serif";
const MONO_FALLBACK = "ui-monospace, 'SF Mono', Menlo, monospace";

export const FONTS: readonly Font[] = [
  {
    id: 'grotesk',
    name: 'Grotesk',
    by: 'Fable',
    text: `'Helvetica Neue', ${SANS_FALLBACK}`,
    display: `'Helvetica Neue', ${SANS_FALLBACK}`,
    mono: `Menlo, ${MONO_FALLBACK}`,
  },
  {
    id: 'bookish',
    name: 'Bookish',
    by: 'Fable',
    text: `Charter, 'Iowan Old Style', ${SERIF_FALLBACK}`,
    display: `Baskerville, 'Hoefler Text', ${SERIF_FALLBACK}`,
    mono: `'Courier New', ${MONO_FALLBACK}`,
  },
  {
    id: 'typewriter',
    name: 'Typewriter',
    by: 'Fable',
    text: `'Avenir Next', ${SANS_FALLBACK}`,
    display: `'American Typewriter', ${SERIF_FALLBACK}`,
    mono: `'Courier New', ${MONO_FALLBACK}`,
  },
  { id: 'vellum', name: 'Vellum', by: 'Neon', text: `Optima, ${SANS_FALLBACK}`, display: `'Iowan Old Style', ${SERIF_FALLBACK}`, mono: `Menlo, ${MONO_FALLBACK}` },
  { id: 'slate', name: 'Slate', by: 'Neon', text: `system-ui, 'Gill Sans', ${SANS_FALLBACK}`, display: `ui-serif, Georgia, serif`, mono: MONO_FALLBACK },
  {
    id: 'lamplight',
    name: 'Lamplight',
    by: 'Neon',
    text: `ui-rounded, ${SANS_FALLBACK}`,
    display: `Palatino, 'Hoefler Text', ${SERIF_FALLBACK}`,
    mono: `'Courier New', ${MONO_FALLBACK}`,
  },
  { id: 'bookplate', name: 'Bookplate', by: 'Astra', text: `'Gill Sans', ${SANS_FALLBACK}`, display: `'Iowan Old Style', Georgia, ui-serif, serif`, mono: `Menlo, ${MONO_FALLBACK}` },
  {
    id: 'sounding',
    name: 'Sounding',
    by: 'Astra',
    text: `system-ui, 'Helvetica Neue', ${SANS_FALLBACK}`,
    display: `ui-rounded, 'Avenir Next', ${SANS_FALLBACK}`,
    mono: MONO_FALLBACK,
  },
  { id: 'nocturne', name: 'Nocturne', by: 'Astra', text: `Optima, ${SANS_FALLBACK}`, display: `'Hoefler Text', Palatino, ui-serif, serif`, mono: `'Courier New', ${MONO_FALLBACK}` },
];

/**
 * The font each theme was drawn with. A theme that is not listed keeps the
 * type of whichever design it is used with.
 */
export const THEME_FONTS: Readonly<Record<string, string>> = {
  newsprint: 'bookish',
  inkwell: 'bookish',
  harbour: 'grotesk',
  terminal: 'typewriter',
  carbon: 'grotesk',
  morning: 'vellum',
  rain: 'slate',
  hearth: 'lamplight',
  quince: 'bookplate',
  estuary: 'sounding',
  mulberry: 'nocturne',
};

/**
 * The font in effect: the chosen one, or the theme's own when the choice is
 * to follow the theme. Null means "leave the design's type alone".
 */
export function fontInEffect(choice: string, themeId: string): Font | null {
  const id = choice === THEME_FONT_ID ? (THEME_FONTS[themeId] ?? DESIGNED_FONT_ID) : choice;
  return FONTS.find((font) => font.id === id) ?? null;
}
