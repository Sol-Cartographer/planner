import type { Look, OwnColours } from '../settings.ts';
import { fontInEffect } from './fonts.ts';
import { isDark, themeFrom, withAccent } from './madethemes.ts';
import { shapeById, shapeStyle } from './shapes.ts';
import type { Surroundings } from './surroundings.ts';
import { DARK_THEME_ID, LIGHT_THEME_ID, MATCH_THEME_ID, OWN_THEME_ID, themeById, themeStyle } from './themes.ts';
import type { ThemeTokens } from './themes.ts';

/** The id of the theme that is shown: of a pair, the one for the light or the dark around Focus. */
export function shownThemeId(look: Look, around: Surroundings): string {
  return around.dark && look.darkTheme !== '' ? look.darkTheme : look.theme;
}

/** A theme as it would be drawn: from the list or worked out, and with the person's accent when they have one. */
export function themeColours(id: string, { own, accent }: Pick<Look, 'own' | 'accent'>, around: Surroundings): ThemeTokens {
  const tokens = themeTokens(id, own, around);
  return accent === '' ? tokens : withAccent(tokens, accent);
}

function themeTokens(id: string, own: OwnColours | null, around: Surroundings): ThemeTokens {
  if (id === OWN_THEME_ID && own) return themeFrom(own);
  if (id !== MATCH_THEME_ID) return themeById(id).tokens;
  return around.theme ? themeFrom(around.theme) : themeById(around.dark ? DARK_THEME_ID : LIGHT_THEME_ID).tokens;
}

/** What the look puts on the root element. What is left as each design has it is not named there at all. */
export function appearance(look: Look, around: Surroundings) {
  const themeId = shownThemeId(look, around);
  const colours = themeColours(themeId, look, around);
  const shape = shapeById(look.shape);
  const font = fontInEffect(look, themeId, around);
  const isResized = look.size !== 1;
  return {
    attributes: {
      'data-layout': look.layout,
      'data-dark': isDark(colours),
      'data-shape': shape ? look.shape : undefined,
      'data-font': font ? look.font : undefined,
      'data-size': isResized ? look.size : undefined,
    },
    style: {
      ...themeStyle(colours),
      ...(themeId === MATCH_THEME_ID && around.theme && { '--rule': around.theme.border }),
      ...(shape && shapeStyle(shape)),
      ...(font && {
        '--font-ui': font.text,
        '--font-round': font.text,
        '--font-display': font.display,
        '--font-serif': font.display,
        '--font-mono': font.mono,
      }),
      ...(isResized && { '--size': look.size }),
    },
  };
}
