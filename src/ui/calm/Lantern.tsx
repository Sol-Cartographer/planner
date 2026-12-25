import { EnergyPicker, ModeSwitch, OfferedKey, SecondaryActions } from '../parts.tsx';
import { Filament } from '../scenes.tsx';
import { Brand, Face, Footer } from './Face.tsx';
import { PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';

/**
 * Lantern (Neon): one frosted slab floating over a dark void, with a round
 * seal docked on its lower edge. Pressing the seal lights a line that burns
 * round the slab's rim for as long as the timer runs.
 *
 * Look is offered twice: under the name at the top, where it is on screen
 * however short the pane is, and in the footer every design keeps.
 */
export function Lantern({ model }: { model: CalmModel }) {
  const { state, session, primary } = model;
  const { parts } = state.look;
  const running = state.phase === 'running';

  return (
    <div class="lantern" data-running={running}>
      <header class="lantern__top">
        <div class="lantern__name">
          <Brand />
          <button type="button" class="focus-link lantern__look" onClick={() => session.openSheet('look')}>
            Look
          </button>
        </div>
        <ModeSwitch mode={state.mode} day={parts.day} onChange={(mode) => session.setMode(mode)} />
      </header>

      {parts.energy && (
        <div class="focus-well lantern__energy">
          <EnergyPicker energy={state.progress.energy} onChange={(energy) => void session.setEnergy(energy)} />
        </div>
      )}

      <PlannedNow model={model} />

      <div class="lantern__stage">
        <div class="lantern__halo" aria-hidden="true" />
        {/* The dock ties the seal to the slab's lower edge, however tall the stage is. */}
        <div class="lantern__dock">
          <section class="focus-glass lantern__slab">
            {model.showLine && <Filament elapsed={model.elapsed} />}
            <Face model={model} clockIn="body" />
          </section>
          <span class="lantern__notch" aria-hidden="true" />
          <button type="button" class="focus-key focus-key--accent lantern__seal" onClick={primary.run}>
            {primary.label}
          </button>
        </div>
      </div>

      <p class="focus-legend lantern__hint">{primary.hint}</p>
      {model.notYet && <OfferedKey action={model.notYet} />}
      <SecondaryActions model={model} />
      <Footer model={model} />
    </div>
  );
}
