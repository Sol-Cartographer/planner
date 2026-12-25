/** What is chosen, in a few words, for the end of each heading in the Look sheet. */

import type { ClockLook, Look, PartsLook } from '../settings.ts';
import { FONTS, NAMED_FONT_ID, TEXT_SIZES, THEME_FONT_ID } from './fonts.ts';
import { shapeById } from './shapes.ts';
import type { Surroundings } from './surroundings.ts';
import { MATCH_THEME_ID, OWN_THEME_ID, themeById } from './themes.ts';

export const AS_DESIGNED = 'As designed';
export const THEMES_OWN = 'The theme’s own';
export const YOUR_OWN = 'Your own';

/** The parts that can be switched off, with what goes when they are. */
export const PARTS: ReadonlyArray<{ id: keyof PartsLook; name: string; note: string }> = [
  { id: 'urgency', name: 'Urgency', note: 'How urgent a task is, from 1 to 10.' },
  { id: 'minis', name: 'Mini tasks', note: 'The small pieces of a task, ticked off one at a time.' },
  { id: 'length', name: 'Lengths', note: 'About how long a task takes.' },
  { id: 'day', name: 'The day plan', note: 'The Day screen, and setting a time for a task.' },
  { id: 'energy', name: 'Energy', note: 'Low, normal or strong, and how many cards that makes today.' },
  { id: 'island', name: 'The island', note: 'Timber, stone and what they build.' },
  { id: 'done', name: 'Done today', note: 'What you finished today, and when.' },
];

export function matchName(around: Surroundings): string {
  return around.theme ? 'Match Obsidian' : 'Match this device';
}

export function coloursChosen(look: Look, around: Surroundings): string {
  const name = (id: string) => {
    if (id === MATCH_THEME_ID) return matchName(around);
    return id === OWN_THEME_ID ? YOUR_OWN : themeById(id).name;
  };
  return look.darkTheme === '' ? name(look.theme) : `${name(look.theme)} and ${name(look.darkTheme)}`;
}

export function shapeChosen(look: Look): string {
  return shapeById(look.shape)?.name ?? AS_DESIGNED;
}

export function lettersChosen(look: Look): string {
  const size = TEXT_SIZES.find(({ scale }) => scale === look.size);
  return size && size.scale !== 1 ? `${fontName(look)}, ${size.name.toLowerCase()}` : fontName(look);
}

function fontName({ font, fontName }: Look): string {
  if (font === NAMED_FONT_ID) return fontName;
  if (font === THEME_FONT_ID) return THEMES_OWN;
  return FONTS.find(({ id }) => id === font)?.name ?? AS_DESIGNED;
}

/** Seconds are named only with minutes, because they are shown only with them. */
export function clockChosen({ minutes, seconds, line }: ClockLook): string {
  const shown = [minutes && 'Minutes', minutes && seconds && 'Seconds', line && 'Progress line'];
  return shown.filter(Boolean).join(', ') || 'Nothing';
}

export function partsChosen(parts: PartsLook): string {
  const isOn = Object.values(parts);
  if (isOn.every(Boolean)) return 'Everything';
  return isOn.some(Boolean) ? 'Some of it' : 'Only the card';
}
