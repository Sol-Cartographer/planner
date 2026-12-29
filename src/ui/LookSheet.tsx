import type { ClockLook, Look } from '../settings.ts';
import { secondsAvailable } from './calm/model.ts';
import { LAYOUTS } from './layouts.ts';
import { LookColours } from './LookColours.tsx';
import { Option, Section, Toggle } from './lookcontrols.tsx';
import { LookGiveAway } from './LookGiveAway.tsx';
import { LookLetters } from './LookLetters.tsx';
import { AS_DESIGNED, PARTS, clockChosen, coloursChosen, lettersChosen, partsChosen, shapeChosen } from './lookwords.ts';
import { BottomSheet } from './parts.tsx';
import type { FocusSession } from './session.ts';
import { DESIGNED_SHAPE_ID, SHAPES } from './shapes.ts';

type SectionProps = { look: Look; onChange: (changes: Partial<Look>) => void };

/** Everything about how Focus looks. Whatever is pressed is applied and saved at once. */
export function LookSheet({ session, look }: { session: FocusSession; look: Look }) {
  const { surroundings: around, openSettings } = session;
  const change = (changes: Partial<Look>) => session.setLook({ ...look, ...changes });

  return (
    <BottomSheet title="Look" onClose={() => session.closeSheet()}>
      <div class="look">
        <Section title="Design" chosen={LAYOUTS.find(({ id }) => id === look.layout)?.name ?? ''} open>
          <Designs look={look} onChange={change} />
        </Section>
        <Section title="Colours" chosen={coloursChosen(look, around)} open>
          <LookColours
            look={look}
            around={around}
            onTry={(changes) => session.tryLook({ ...look, ...changes })}
            onChange={change}
            onShowHalf={(dark) => session.showHalf(dark)}
          />
        </Section>
        <Section title="Buttons" chosen={shapeChosen(look)}>
          <Shapes look={look} onChange={change} />
        </Section>
        <Section title="Letters" chosen={lettersChosen(look)}>
          <LookLetters look={look} onChange={change} />
        </Section>
        <Section title="Timer" chosen={clockChosen(look.clock)}>
          <Clock look={look} onChange={change} />
        </Section>
        <Section title="What you see" chosen={partsChosen(look.parts)}>
          <Parts look={look} onChange={change} />
        </Section>
        <Section title="Give this look away" chosen="">
          <LookGiveAway look={look} onChange={change} />
        </Section>
        {openSettings && (
          <button type="button" class="focus-link look__more" onClick={() => openSettings()}>
            More settings
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

function Designs({ look, onChange }: SectionProps) {
  const chosen = LAYOUTS.find(({ id }) => id === look.layout);
  return (
    <>
      <div class="look__designs">
        {LAYOUTS.map((layout) => (
          <Option label={layout.name} title={layout.idea} chosen={look.layout === layout.id} onChoose={() => onChange({ layout: layout.id })} />
        ))}
      </div>
      {chosen && <p class="focus-small">{chosen.idea}</p>}
    </>
  );
}

function Shapes({ look, onChange }: SectionProps) {
  return (
    <div class="look__options">
      {/* Each shows its own shape. With no value to follow, the first has the corners it was designed with. */}
      <Option
        label={AS_DESIGNED}
        chosen={look.shape === DESIGNED_SHAPE_ID}
        style={{ '--shape-key': 'initial' }}
        onChoose={() => onChange({ shape: DESIGNED_SHAPE_ID })}
      />
      {SHAPES.map((shape) => (
        <Option
          label={shape.name}
          chosen={look.shape === shape.id}
          style={{ '--shape-key': shape.key }}
          onChoose={() => onChange({ shape: shape.id })}
        />
      ))}
    </div>
  );
}

function Clock({ look, onChange }: SectionProps) {
  const { clock } = look;
  const setClock = (change: Partial<ClockLook>) => onChange({ clock: { ...clock, ...change } });
  const seconds = secondsAvailable(clock);
  return (
    <>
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
    </>
  );
}

function Parts({ look, onChange }: SectionProps) {
  return (
    <>
      <p class="focus-small">What is off is only out of sight. Nothing you wrote is lost.</p>
      {PARTS.map(({ id, name, note }) => (
        <Toggle label={name} note={note} on={look.parts[id]} onChange={(on) => onChange({ parts: { ...look.parts, [id]: on } })} />
      ))}
    </>
  );
}
