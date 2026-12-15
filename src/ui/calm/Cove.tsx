import { EnergyPicker, ModeSwitch, SecondaryActions } from '../parts.tsx';
import { Crossing } from '../scenes.tsx';
import { Brand, Face, Footer } from './Face.tsx';
import type { CalmModel } from './model.ts';

/**
 * Cove (Astra): a paper boat waits at a jetty with the island across the
 * water. Starting sends it over, so five minutes has somewhere to arrive, and
 * the countdown sits quietly in the status row instead of leading the screen.
 */
export function Cove({ model }: { model: CalmModel }) {
  const { state, session, primary } = model;

  return (
    <div class="cove">
      <header class="cove__top">
        <Brand />
        <ModeSwitch mode={state.mode} onChange={(mode) => session.setMode(mode)} />
      </header>

      <section class="cove__card">
        <Crossing elapsed={model.elapsed} />
        <div class="cove__body">
          <Face model={model} clockIn="status" />
          <button type="button" class="focus-key focus-key--accent cove__start" onClick={primary.run}>
            <span>{primary.label}</span>
            <span class="focus-legend">{primary.hint}</span>
          </button>
        </div>
      </section>

      <SecondaryActions model={model} />

      <div class="cove__energy">
        <span class="focus-legend">Energy today</span>
        <EnergyPicker energy={state.progress.energy} onChange={(energy) => void session.setEnergy(energy)} />
      </div>

      <Footer model={model} />
    </div>
  );
}
