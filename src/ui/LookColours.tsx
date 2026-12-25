import type { Look, OwnColours } from '../settings.ts';
import { shownThemeId, themeColours } from './appearance.ts';
import { Option, ThemeTile, Toggle } from './lookcontrols.tsx';
import { YOUR_OWN, matchName } from './lookwords.ts';
import { isDark } from './madethemes.ts';
import type { Surroundings } from './surroundings.ts';
import { DARK_THEME_ID, LIGHT_THEME_ID, MATCH_THEME_ID, OWN_THEME_ID, THEMES } from './themes.ts';

const GROUPS = [
  { name: 'Light', themes: THEMES.filter((theme) => !theme.dark) },
  { name: 'Dark', themes: THEMES.filter((theme) => theme.dark) },
];

type Change = (changes: Partial<Look>) => void;

/**
 * The colours: what is around Focus, one theme of the list, or one's own; one for always, or a pair. Of a
 * pair, the half that is chosen for is the half on screen, so whatever is pressed can be seen.
 */
export function LookColours({
  look,
  around,
  onTry,
  onChange,
  onShowHalf,
}: {
  look: Look;
  around: Surroundings;
  /** For a colour that is still being picked. */
  onTry: Change;
  onChange: Change;
  onShowHalf: (dark: boolean) => void;
}) {
  const shown = shownThemeId(look, around);
  const colours = themeColours(shown, look, around);
  const isPair = look.darkTheme !== '';
  const choose = (id: string): Partial<Look> => (isPair && around.dark ? { darkTheme: id } : { theme: id });
  // The first theme of one's own starts from the colours on screen, so that there is something to change.
  const own = look.own ?? { page: colours.ground, card: colours.body, accent: colours.accent };

  return (
    <>
      <ThemeTile
        name={matchName(around)}
        note={around.theme ? 'Its colours and fonts, light or dark.' : 'Light or dark, as it changes.'}
        colours={themeColours(MATCH_THEME_ID, look, around)}
        chosen={shown === MATCH_THEME_ID}
        onChoose={() => onChange({ theme: MATCH_THEME_ID, darkTheme: '' })}
      />

      {shown !== MATCH_THEME_ID && (
        <Toggle
          label="Light and dark"
          note="One theme for when it is light, another for when it is dark."
          on={isPair}
          onChange={(on) => onChange(on ? pairOf(shown, isDark(colours)) : { theme: shown, darkTheme: '' })}
        />
      )}
      {isPair && (
        <div class="look__options" role="group" aria-label="Choose a theme for">
          <Option label="When light" chosen={!around.dark} onChoose={() => onShowHalf(false)} />
          <Option label="When dark" chosen={around.dark} onChoose={() => onShowHalf(true)} />
        </div>
      )}

      {GROUPS.map((group) => (
        <div class="look__group">
          <span class="focus-legend">{group.name}</span>
          <div class="look__themes">
            {group.themes.map((theme) => (
              <ThemeTile
                name={theme.name}
                title={`${theme.mood} (by ${theme.by})`}
                colours={themeColours(theme.id, look, around)}
                chosen={shown === theme.id}
                onChoose={() => onChange(choose(theme.id))}
              />
            ))}
          </div>
        </div>
      ))}

      <ThemeTile
        name={YOUR_OWN}
        note="Three colours you pick. They shift a little if words could not be read on them."
        colours={themeColours(OWN_THEME_ID, { ...look, own }, around)}
        chosen={shown === OWN_THEME_ID}
        onChoose={() => onChange({ ...choose(OWN_THEME_ID), own })}
      />
      {shown === OWN_THEME_ID ? (
        <OwnWells own={{ ...own, accent: look.accent || own.accent }} onTry={onTry} onChange={onChange} />
      ) : (
        <div class="look__wells">
          <Well name="Accent" colour={look.accent || colours.accent} change={(accent) => ({ accent })} onTry={onTry} onChange={onChange} />
          {look.accent !== '' && (
            <button type="button" class="focus-link" onClick={() => onChange({ accent: '' })}>
              The theme’s own accent
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Any of the three makes them all the person's own, the accent with them, so none is left over the next theme they try. */
function OwnWells({ own, onTry, onChange }: { own: OwnColours; onTry: Change; onChange: Change }) {
  const pick = (part: Partial<OwnColours>): Partial<Look> => ({ own: { ...own, ...part }, accent: '' });
  return (
    <div class="look__wells">
      <Well name="Page" colour={own.page} change={(page) => pick({ page })} onTry={onTry} onChange={onChange} />
      <Well name="Card" colour={own.card} change={(card) => pick({ card })} onTry={onTry} onChange={onChange} />
      <Well name="Accent" colour={own.accent} change={(accent) => pick({ accent })} onTry={onTry} onChange={onChange} />
    </div>
  );
}

/** A colour, and the picker of the device behind it. */
function Well({
  name,
  colour,
  change,
  onTry,
  onChange,
}: {
  name: string;
  colour: string;
  change: (colour: string) => Partial<Look>;
  onTry: Change;
  onChange: Change;
}) {
  return (
    <label class="look__well">
      <input
        type="color"
        value={colour}
        onInput={(event) => onTry(change(event.currentTarget.value))}
        onChange={(event) => onChange(change(event.currentTarget.value))}
      />
      {name}
    </label>
  );
}

/** What one theme becomes when the switch is turned on: it keeps the half it suits, and the other gets one of Focus's own. */
function pairOf(themeId: string, suitsDark: boolean): Partial<Look> {
  return suitsDark ? { theme: LIGHT_THEME_ID, darkTheme: themeId } : { theme: themeId, darkTheme: DARK_THEME_ID };
}
