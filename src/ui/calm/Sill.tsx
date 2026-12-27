import { SecondaryActions } from '../parts.tsx';
import { Brand } from './Face.tsx';
import { Anchor, DayLink, Facts, PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';
import { SillCard } from './SillCard.tsx';
import { SillShore } from './SillShore.tsx';

/**
 * Sill (Neon): a dim room crossed by one edge-to-edge band of daylight, like
 * sun on a windowsill. The usual hierarchy is turned over: the task, and
 * everything daunting about it, sits small in a shaded ledge, and only the
 * first tiny step is large and lit. While the timer runs, the same words in
 * the glass colours are wiped across the sill from the left, so time is light
 * crossing a surface and nothing has to tick.
 *
 * Sill is one screen, with no mode switch and no energy row. The Day opens from
 * the top bar, today's run is a thin rail under it, stuck and capture open
 * inside the sill, and the island and everything put away lie along the bottom.
 */
export function Sill({ model }: { model: CalmModel }) {
  return (
    <div class="sill" data-running={model.state.phase === 'running'}>
      <TopBar model={model} />
      <RunRail model={model} />
      <PlannedNow model={model} />
      <SillCard model={model} />

      {/* The row's own spacing would be left behind as a gap, so it goes when no key can act. */}
      {model.smallKeys.length > 0 && (
        <div class="sill__controls">
          <SecondaryActions model={model} />
        </div>
      )}

      <SillShore model={model} />
    </div>
  );
}

/** The top bar: the name with the ways to the Day and to Look under it, and at the far end how long until the next thing. */
function TopBar({ model }: { model: CalmModel }) {
  return (
    <header class="sill__top">
      <div class="sill__name">
        <Brand />
        <div class="sill__places">
          <DayLink model={model} />
          <button type="button" class="focus-link" onClick={() => model.session.openSheet('look')}>
            Look
          </button>
        </div>
      </div>
      <Anchor model={model} otherwise="Today" />
    </header>
  );
}

/**
 * Today's run as a thin rail, with what is known about the card at its end: one
 * segment a card, the current one lit. One still ahead asks for another card.
 */
function RunRail({ model }: { model: CalmModel }) {
  const { state, session, card, position } = model;
  if (state.run.length === 0) return null;

  // Offered only from a waiting card: a stray tap on a thin rail must never end a running timer.
  const canSwitch = card !== null && state.phase === 'card';

  return (
    <div class="sill__rail" role="group" aria-label={position || 'Today’s run'}>
      <div class="sill__segments">
        {state.run.map((_, index) => {
          const place = index < state.position ? 'done' : index === state.position ? 'current' : 'ahead';
          return place === 'ahead' && canSwitch ? (
            <button
              type="button"
              class="sill__segment"
              data-place={place}
              aria-label="Another card"
              title="Another card"
              onClick={() => void session.another()}
            />
          ) : (
            <span class="sill__segment" data-place={place} />
          );
        })}
      </div>
      <Facts model={model} />
    </div>
  );
}
