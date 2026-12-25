import { CaptureInPlace, EnergyPicker, ModeSwitch, OfferedKey, SecondaryActions, StuckOptions } from '../parts.tsx';
import { Brand, Face, Footer } from './Face.tsx';
import { PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';

/**
 * Instrument (Fable): a desk instrument. A glass display holds the card, and
 * everything you press is a key that sits in a well and travels when pushed.
 * Stuck and capture appear on the display itself, as they would on a device.
 *
 * Look is offered twice: under the name at the top, where it is on screen
 * however short the pane is, and in the footer every design keeps.
 */
export function Instrument({ model }: { model: CalmModel }) {
  const { state, session, primary, runSize } = model;
  const { parts } = state.look;

  return (
    <div class="instrument">
      <header class="instrument__top">
        <div class="instrument__name">
          <Brand />
          <button type="button" class="focus-link instrument__look" onClick={() => session.openSheet('look')}>
            Look
          </button>
        </div>
        <ModeSwitch mode={state.mode} day={parts.day} onChange={(mode) => session.setMode(mode)} />
      </header>

      <PlannedNow model={model} />

      <section class="focus-glass instrument__display">
        {state.sheet === 'stuck' ? (
          <div class="focus-face">
            <span class="focus-legend">What is in the way?</span>
            <StuckOptions onChoose={(reason) => void session.stuck(reason)} />
          </div>
        ) : state.sheet === 'capture' ? (
          <div class="focus-face">
            <CaptureInPlace model={model} />
          </div>
        ) : (
          <Face model={model} clockIn="body" />
        )}
        {state.timer && model.showLine && (
          <div class="instrument__bar" aria-hidden="true">
            <div class="instrument__bar-fill" style={{ width: `${model.elapsed * 100}%` }} />
          </div>
        )}
      </section>

      {parts.energy && (
        <div class="instrument__energy">
          <div class="instrument__legend-row focus-legend">
            <span>Energy today</span>
            <span>{runSize}</span>
          </div>
          <div class="focus-well">
            <EnergyPicker energy={state.progress.energy} onChange={(energy) => void session.setEnergy(energy)} />
          </div>
        </div>
      )}

      <div class="focus-well instrument__primary">
        <button type="button" class="focus-key focus-key--accent instrument__start" onClick={primary.run}>
          <span class="instrument__start-label">{primary.label}</span>
          <span class="focus-legend">{primary.hint}</span>
        </button>
        {/* The no answer shares the well with the yes, so the two are read as one pair. */}
        {model.notYet && <OfferedKey action={model.notYet} />}
      </div>

      {/* A well with no key in it would be an empty socket, so it goes when the keys do. */}
      {model.smallKeys.length > 0 && (
        <div class="focus-well">
          <SecondaryActions model={model} />
        </div>
      )}

      <Footer model={model} />
    </div>
  );
}
