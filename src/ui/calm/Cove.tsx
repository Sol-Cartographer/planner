import { Head } from '../Head.tsx';
import { EnergyPicker, OfferedKey, SecondaryActions } from '../parts.tsx';
import { Crossing } from '../scenes.tsx';
import { Face, Footer } from './Face.tsx';
import { PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';
import { CaughtOnTheWay } from './Win.tsx';

/**
 * Cove (Astra): a paper boat waits at a jetty with the island across the
 * water. Starting sends it over, so the time has somewhere to arrive, and
 * the countdown sits quietly in the status row instead of leading the screen.
 * With the progress line switched off the boat waits at the jetty: the water
 * is the card's picture and stays, but nothing in it measures the time.
 */
export function Cove({ model }: { model: CalmModel }) {
  const { state, session, primary } = model;
  const { parts } = state.look;

  return (
    <div class="cove">
      <Head state={state} session={session} />

      <PlannedNow model={model} />

      <section class="cove__card">
        <Crossing elapsed={model.showLine ? model.elapsed : 0} />
        <div class="cove__body">
          <Face model={model} clockIn="status" />
          <button type="button" class="focus-key focus-key--accent cove__start" onClick={primary.run}>
            <span>{primary.label}</span>
            <span class="focus-legend">{primary.hint}</span>
          </button>
          {model.notYet && <OfferedKey action={model.notYet} />}
          <CaughtOnTheWay session={session} />
        </div>
      </section>

      <SecondaryActions model={model} />

      {parts.energy && (
        <div class="cove__energy">
          <span class="focus-legend">Energy today</span>
          <EnergyPicker energy={state.progress.energy} onChange={(energy) => void session.setEnergy(energy)} />
        </div>
      )}

      <Footer model={model} />
    </div>
  );
}
