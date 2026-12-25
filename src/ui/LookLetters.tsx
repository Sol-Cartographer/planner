import type { Look } from '../settings.ts';
import { DESIGNED_FONT_ID, FONTS, NAMED_FONT_ID, TEXT_SIZES, THEME_FONT_ID } from './fonts.ts';
import { Option } from './lookcontrols.tsx';
import { AS_DESIGNED, THEMES_OWN } from './lookwords.ts';

const NAME_ID = 'focus-look-font';

/** How large everything is drawn, and in which font: one of the list, or any other on the device. */
export function LookLetters({ look, onChange }: { look: Look; onChange: (changes: Partial<Look>) => void }) {
  return (
    <>
      <div class="look__sizes" role="group" aria-label="Text size">
        {TEXT_SIZES.map(({ scale, name }) => (
          <button type="button" class="look__option" aria-label={name} title={name} aria-pressed={look.size === scale} onClick={() => onChange({ size: scale })}>
            <span aria-hidden="true" style={{ fontSize: `${scale}em` }}>
              A
            </span>
          </button>
        ))}
      </div>

      <div class="look__options">
        <Option label={THEMES_OWN} chosen={look.font === THEME_FONT_ID} onChoose={() => onChange({ font: THEME_FONT_ID })} />
        <Option label={AS_DESIGNED} chosen={look.font === DESIGNED_FONT_ID} onChoose={() => onChange({ font: DESIGNED_FONT_ID })} />
        {FONTS.map((font) => (
          <Option
            label={font.name}
            title={`By ${font.by}`}
            chosen={look.font === font.id}
            style={{ fontFamily: font.display }}
            onChoose={() => onChange({ font: font.id })}
          />
        ))}
      </div>

      <div class="look__field">
        <label class="focus-legend" for={NAME_ID}>
          Another font, by its name
        </label>
        {/* Taken when the field is left and not at every letter, or the page would jump through fonts nobody meant. */}
        <input
          id={NAME_ID}
          class="focus-input"
          type="text"
          placeholder="Futura"
          autocomplete="off"
          autocorrect="off"
          spellcheck={false}
          value={look.font === NAMED_FONT_ID ? look.fontName : ''}
          onChange={(event) => {
            const fontName = event.currentTarget.value.trim();
            onChange({ fontName, font: fontName === '' ? THEME_FONT_ID : NAMED_FONT_ID });
          }}
        />
        <p class="focus-small">If nothing changes, this device does not have it.</p>
      </div>
    </>
  );
}
