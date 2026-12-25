/**
 * Themes that are worked out and not drawn: from the app around Focus, or from three colours the person
 * picked. Either can be anything, so the last step makes the words readable whatever came in.
 */

import { contrast, luminance, mix } from './contrast.ts';
import { CONTRAST_RULES, MAIN_TEXT, SMALL_TEXT } from './themes.ts';
import type { ThemeTokens, WordColour } from './themes.ts';

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/**
 * `base.css` lights and shades its surfaces, and some designs darken a key that is pressed. Words are
 * written on all of that, and none of it is more than this share of white or black away.
 */
const SHADE = 0.1;

/** Colours are moved by a fiftieth of the way at a time. */
const STEPS = 50;

/** What a theme can be worked out from. The page, the card and the accent are enough. */
export interface Colours {
  page: string;
  card: string;
  accent: string;
  key?: string;
  text?: string;
  muted?: string;
  onAccent?: string;
}

/** The shares mixed in here are what the drawn themes come to, by eye. */
export function themeFrom(colours: Colours): ThemeTokens {
  const { page, accent } = colours;
  const end = colours.text ? endOf(colours.text, [colours.card, page]) : bestOn(colours.card);
  const card = surfaceFor(end, colours.card, MAIN_TEXT);
  const ink = colours.text ?? mix(end, card, 0.08);
  const muted = colours.muted ?? mix(ink, card, 0.35);
  const well = mix(card, BLACK, end === WHITE ? 0.3 : 0.06);
  return readable({
    ground: page,
    body: card,
    well,
    key: keyOn(card, end, colours.key),
    ink,
    muted,
    glass: mix(end === WHITE ? well : card, accent, 0.1),
    glassInk: ink,
    glassMuted: muted,
    accent,
    accentInk: colours.onAccent ?? mix(bestOn(accent), accent, 0.08),
  });
}

/** The same theme with another accent. */
export function withAccent(tokens: ThemeTokens, colour: string): ThemeTokens {
  const end = bestOn(colour);
  const accent = surfaceFor(end, colour, SMALL_TEXT);
  return { ...tokens, accent, accentInk: wordsFor(end, mix(end, accent, 0.08), accent, SMALL_TEXT) };
}

/**
 * Holds colours to every rule in `CONTRAST_RULES`. Words move towards white or black, whichever they are
 * nearer to, and no further than they have to. Where even white or black could not be read, the surface
 * gives way first.
 */
export function readable(draft: ThemeTokens): ThemeTokens {
  const tokens = { ...draft };
  const onCard = endOf(draft.ink, [draft.body, draft.key, draft.well, draft.ground]);
  const onGlass = endOf(draft.glassInk, [draft.glass]);
  const onAccent = endOf(draft.accentInk, [draft.accent]);
  const ends: Record<WordColour, string> = { ink: onCard, muted: onCard, glassInk: onGlass, glassMuted: onGlass, accentInk: onAccent };

  for (const { text, on, atLeast } of CONTRAST_RULES) tokens[on] = surfaceFor(ends[text], tokens[on], atLeast);
  for (const { text, on, atLeast } of CONTRAST_RULES) tokens[text] = wordsFor(ends[text], tokens[text], tokens[on], atLeast);
  return tokens;
}

/** Light words on dark surfaces. */
export function isDark(tokens: ThemeTokens): boolean {
  return luminance(tokens.ink) > luminance(tokens.body);
}

/**
 * The key an app draws, where it can be told from the card: some draw only a border, and here a key has none.
 * Otherwise a shade nearer to the words, or further from them on a middling card, where nearer would cost
 * their contrast.
 */
function keyOn(card: string, end: string, given = card): string {
  const standsOff = (key: string) => contrast(key, card) >= 1.15;
  if (standsOff(given)) return given;
  return moved(card, contrast(end, card) > 12 ? end : opposite(end), standsOff);
}

function bestOn(surface: string): string {
  return contrast(WHITE, surface) > contrast(BLACK, surface) ? WHITE : BLACK;
}

/** White for light words and black for dark ones, judged on the surface they already read best on. */
function endOf(words: string, surfaces: string[]): string {
  const best = surfaces.reduce((a, b) => (contrast(words, b) > contrast(words, a) ? b : a));
  return luminance(words) >= luminance(best) ? WHITE : BLACK;
}

function opposite(end: string): string {
  return end === WHITE ? BLACK : WHITE;
}

/** The surface, or the nearest to it that white or black words can be read on. */
function surfaceFor(end: string, surface: string, atLeast: number): string {
  return moved(surface, opposite(end), (colour) => reads(end, colour, atLeast));
}

/** The words, as far towards white or black as it takes to read them on this surface. */
function wordsFor(end: string, words: string, surface: string, atLeast: number): string {
  return moved(words, end, (colour) => reads(colour, surface, atLeast));
}

/** The colour, moved towards `end` until it will do. */
function moved(colour: string, end: string, willDo: (colour: string) => boolean): string {
  for (let step = 0; step < STEPS; step++) {
    const next = mix(colour, end, step / STEPS);
    if (willDo(next)) return next;
  }
  return end;
}

function reads(words: string, surface: string, atLeast: number): boolean {
  const shades = [surface, mix(surface, WHITE, SHADE), mix(surface, BLACK, SHADE)];
  return shades.every((shade) => contrast(words, shade) >= atLeast);
}
