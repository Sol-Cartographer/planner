import type { Look } from '../settings.ts';
import type { AppTheme, Surroundings } from './surroundings.ts';
import { MATCH_THEME_ID } from './themes.ts';
import type { Designer } from './themes.ts';

/**
 * Fonts, and how large they are drawn.
 *
 * Every font in the list ships with macOS and iOS, so the plugin never downloads one. A theme can name
 * the font it was drawn with, and shows it unless the person chose another.
 */
export interface Font extends FontStacks {
  id: string;
  name: string;
  by: Designer;
}

export interface FontStacks {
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

/** The font the person named, whatever is on the device. */
export const NAMED_FONT_ID = 'named';

/** The five steps of "Text size". Everything is drawn larger with it, keys and gaps too, so nothing grows into its neighbour. */
export const TEXT_SIZES: ReadonlyArray<{ scale: number; name: string }> = [
  { scale: 0.9, name: 'Small' },
  { scale: 1, name: 'Normal' },
  { scale: 1.1, name: 'Large' },
  { scale: 1.2, name: 'Larger' },
  { scale: 1.3, name: 'Largest' },
];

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

/** The type to draw in, for the theme that is shown. Null leaves each design's own alone. */
export function fontInEffect(look: Pick<Look, 'font' | 'fontName'>, themeId: string, around: Surroundings): FontStacks | null {
  if (look.font === NAMED_FONT_ID) return look.fontName === '' ? null : namedFont(look.fontName);
  if (look.font === THEME_FONT_ID && themeId === MATCH_THEME_ID && around.theme) return appFont(around.theme);
  const id = look.font === THEME_FONT_ID ? THEME_FONTS[themeId] : look.font;
  return FONTS.find((font) => font.id === id) ?? null;
}

/** One font for everything that is read. Quotes and backslashes would end the name early in CSS, and no font has them. */
function namedFont(name: string): FontStacks {
  const stack = `'${name.replace(/['"\\]/g, '')}', ${SANS_FALLBACK}`;
  return { text: stack, display: stack, mono: stack };
}

function appFont(theme: AppTheme): FontStacks {
  return { text: theme.interfaceFont, display: theme.textFont, mono: theme.monospaceFont };
}
