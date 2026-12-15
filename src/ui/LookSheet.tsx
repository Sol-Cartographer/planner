import type { ClockLook, LayoutId, Look } from '../settings.ts';
import { secondsAvailable } from './calm/model.ts';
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

/** Where layout, colour theme, shape, font and the clock's three switches are chosen. Changes apply at once. */
export function LookSheet({ look, onChange, onClose }: { look: Look; onChange: (look: Look) => void; onClose: () => void }) {
  const { clock } = look;
  const setClock = (change: Partial<ClockLook>) => onChange({ ...look, clock: { ...clock, ...change } });
  const seconds = secondsAvailable(clock);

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

        <span class="focus-legend">Clock</span>
        <div class="look__clock">
          <Toggle label="Minutes" note="The time left, as a number." on={clock.minutes} onChange={(minutes) => setClock({ minutes })} />
          {/* Shown off while it cannot act, and it comes back as it was left when Minutes is turned on again. */}
          <Toggle
            label="Seconds"
            note={seconds ? '04:59, where minutes alone would say 5 min left.' : 'Needs Minutes. Seconds alone say nothing.'}
            on={seconds && clock.seconds}
            unavailable={!seconds}
            onChange={(on) => setClock({ seconds: on })}
          />
          <Toggle label="Progress line" note="The design’s own drawing of the time passing." on={clock.line} onChange={(line) => setClock({ line })} />
        </div>
      </div>
    </BottomSheet>
  );
}

/** One switch with its name and a line saying what it does. The whole row is the target, not only the box. */
function Toggle({
  label,
  note,
  on,
  unavailable = false,
  onChange,
}: {
  label: string;
  note: string;
  on: boolean;
  unavailable?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label class="look__toggle" data-unavailable={unavailable}>
      <input type="checkbox" checked={on} disabled={unavailable} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span>
        {label}
        <span class="focus-small">{note}</span>
      </span>
    </label>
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
