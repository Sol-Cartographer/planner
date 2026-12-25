/** A look as one line of text, to give to someone, and back. */

import type { Look, OwnColours } from '../settings.ts';
import { DESIGNED_FONT_ID, FONTS, NAMED_FONT_ID, THEME_FONT_ID } from './fonts.ts';
import { LAYOUTS } from './layouts.ts';
import { DESIGNED_SHAPE_ID, SHAPES } from './shapes.ts';
import { MATCH_THEME_ID, OWN_THEME_ID, THEMES } from './themes.ts';

/** Longer than the name of any font. */
const LONGEST_NAME = 60;

const layoutIds: readonly string[] = LAYOUTS.map(({ id }) => id);
const themeIds: readonly string[] = [...THEMES.map(({ id }) => id), MATCH_THEME_ID, OWN_THEME_ID];
const shapeIds: readonly string[] = [...SHAPES.map(({ id }) => id), DESIGNED_SHAPE_ID];
const fontIds: readonly string[] = [...FONTS.map(({ id }) => id), THEME_FONT_ID, DESIGNED_FONT_ID, NAMED_FONT_ID];

/** Text size, the timer and what is on screen are left out: those are about the person and not about the look. */
export function lookAsText({ layout, theme, darkTheme, accent, own, shape, font, fontName }: Look): string {
  return `Focus look ${JSON.stringify({ layout, theme, darkTheme, accent, own, shape, font, fontName })}`;
}

/**
 * The look in what was pasted, or null when there is none in it. It may come from anyone, so only fields that are
 * known and make sense are taken, and the rest is passed over.
 */
export function lookFromText(text: string): Partial<Look> | null {
  const given = objectIn(text);
  const look: Partial<Look> = {};
  if (isOneOf(layoutIds, given.layout)) look.layout = given.layout as Look['layout'];
  if (isOneOf(themeIds, given.theme)) look.theme = given.theme;
  if (given.darkTheme === '' || isOneOf(themeIds, given.darkTheme)) look.darkTheme = given.darkTheme;
  if (given.accent === '' || isColour(given.accent)) look.accent = given.accent;
  if (isOwn(given.own)) look.own = { page: given.own.page, card: given.own.card, accent: given.own.accent };
  if (isOneOf(shapeIds, given.shape)) look.shape = given.shape;
  if (isOneOf(fontIds, given.font)) look.font = given.font;
  if (typeof given.fontName === 'string' && given.fontName.length <= LONGEST_NAME) look.fontName = given.fontName;
  return Object.keys(look).length === 0 ? null : look;
}

/** What stands between the braces. People paste a little more or less than they were given, and some apps bend the quotes. */
function objectIn(text: string): Record<string, unknown> {
  const [braces = ''] = /\{.*\}/s.exec(text) ?? [];
  try {
    return JSON.parse(braces.replace(/[“”„]/g, '"')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function isOneOf(ids: readonly string[], value: unknown): value is string {
  return typeof value === 'string' && ids.includes(value);
}

function isColour(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function isOwn(value: unknown): value is OwnColours {
  const { page, card, accent } = (value ?? {}) as Record<string, unknown>;
  return isColour(page) && isColour(card) && isColour(accent);
}
