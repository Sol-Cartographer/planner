import type { LayoutId, Look } from '../settings.ts';
import { BottomSheet } from './parts.tsx';
import { DESIGNED_FONT_ID, FONTS, THEME_FONT_ID } from './fonts.ts';
import { DESIGNED_SHAPE_ID, SHAPES } from './shapes.ts';
import { THEMES } from './themes.ts';

const LAYOUTS: ReadonlyArray<{ id: LayoutId; name: string; by: string; idea: string }> = [
  { id: 'instrument', name: 'Instrument', by: 'Fable', idea: 'A desk instrument with a glass display and keys that travel.' },
  { id: 'lantern', name: 'Lantern', by: 'Neon', idea: 'A floating slab whose rim burns down as the timer runs.' },
  { id: 'cove', name: 'Cove', by: 'Astra', idea: 'A paper boat that crosses to the island while you work.' },
  { id: 'folio', name: 'Folio', by: 'Fable', idea: 'One typeset page. Its top rule fills with colour as the timer runs.' },
  { id: 'sill', name: 'Sill', by: 'Neon', idea: 'A dim room with one band of daylight. Only the first step sits in the light.' },
  { id: 'brace', name: 'Brace', by: 'Astra', idea: 'A printer’s brace gathers the first step and the Start key, and is traced as you work.' },
];

/** Where layout, colour theme and the quiet clock are chosen. Changes apply at once. */
export function LookSheet({ look, onChange, onClose }: { look: Look; onChange: (look: Look) => void; onClose: () => void }) {
  return (
    <BottomSheet title="Look" onClose={onClose}>
      <div class="look">
        <span class="focus-legend">Layout</span>
        <div class="look__layouts">
          {LAYOUTS.map((layout) => (
            <button
              type="button"
              class="look__layout"
              aria-pressed={look.layout === layout.id}
              onClick={() => onChange({ ...look, layout: layout.id })}
            >
              <span class="look__name">{layout.name}</span>
              <span class="focus-legend">By {layout.by}</span>
              <span class="focus-small">{layout.idea}</span>
            </button>
          ))}
        </div>

        <span class="focus-legend">Colour</span>
        <div class="look__themes">
          {THEMES.map((theme) => (
            <button
              type="button"
              class="look__theme"
              aria-pressed={look.theme === theme.id}
              title={`${theme.mood} (by ${theme.by})`}
              onClick={() => onChange({ ...look, theme: theme.id, font: THEME_FONT_ID })}
            >
              <span
                class="look__swatch"
                aria-hidden="true"
                style={{ background: theme.tokens.body, borderColor: theme.tokens.ground }}
              >
                <span style={{ background: theme.tokens.glass }} />
                <span style={{ background: theme.tokens.accent }} />
              </span>
              <span class="look__name">{theme.name}</span>
            </button>
          ))}
        </div>

        <span class="focus-legend">Button shape</span>
        <div class="look__options">
          <Option label="As designed" chosen={look.shape === DESIGNED_SHAPE_ID} onChoose={() => onChange({ ...look, shape: DESIGNED_SHAPE_ID })} />
          {SHAPES.map((shape) => (
            <Option
              label={shape.name}
              by={shape.by}
              chosen={look.shape === shape.id}
              style={{ borderRadius: shape.radius }}
              onChoose={() => onChange({ ...look, shape: shape.id })}
            />
          ))}
        </div>

        <span class="focus-legend">Font</span>
        <div class="look__options">
          <Option label="The theme's own" chosen={look.font === THEME_FONT_ID} onChoose={() => onChange({ ...look, font: THEME_FONT_ID })} />
          <Option label="As designed" chosen={look.font === DESIGNED_FONT_ID} onChoose={() => onChange({ ...look, font: DESIGNED_FONT_ID })} />
          {FONTS.map((font) => (
            <Option
              label={font.name}
              by={font.by}
              chosen={look.font === font.id}
              style={{ fontFamily: font.display }}
              onChoose={() => onChange({ ...look, font: font.id })}
            />
          ))}
        </div>

        <label class="look__toggle">
          <input
            type="checkbox"
            checked={look.quietClock}
            onChange={(event) => onChange({ ...look, quietClock: event.currentTarget.checked })}
          />
          <span>
            Quiet clock
            <span class="focus-small">Shows minutes left instead of ticking seconds.</span>
          </span>
        </label>
      </div>
    </BottomSheet>
  );
}

/** One choice in a row of options; `style` lets it preview itself, in its own shape or typeface. */
function Option({
  label,
  by,
  chosen,
  style,
  onChoose,
}: {
  label: string;
  by?: string;
  chosen: boolean;
  style?: Record<string, string>;
  onChoose: () => void;
}) {
  return (
    <button type="button" class="look__option" aria-pressed={chosen} title={by ? `By ${by}` : undefined} style={style} onClick={onChoose}>
      {label}
    </button>
  );
}
