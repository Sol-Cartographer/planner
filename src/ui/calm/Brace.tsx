import { DoneTodayLink } from '../DoneToday.tsx';
import { SecondaryActions } from '../parts.tsx';
import { IslandScene } from '../scenes.tsx';
import { BraceCard } from './BraceCard.tsx';
import { BraceLists } from './BraceLists.tsx';
import { Brand } from './Face.tsx';
import { Anchor, DayLink, PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';

/**
 * Brace (Astra): a quiet page of type. A printer's brace in the left margin
 * gathers the one line to read and the one thing to press, so on coming back
 * the eye can go straight to it without taking in the whole task again. The
 * brace is the clock: it is traced in the accent colour as the timer runs.
 *
 * Brace has no mode switch and no energy picker. It is one continuous page: the
 * card, then the island, then two folded sections for today and for what is put
 * away. Capture stays in the header, always within reach, and so do the Day and
 * Look, as quiet words beside the page's name: the foot, where the other way
 * into Look is, can be more than a screen down.
 */
export function Brace({ model }: { model: CalmModel }) {
  const { state, session } = model;
  // Capture has its fixed place in the header, so only the other small keys are drawn under the card.
  const ways = model.smallKeys.filter((key) => key !== 'capture');

  return (
    <div class="brace">
      <header class="brace__top">
        <div>
          <div class="brace__name">
            <Brand />
            <DayLink model={model} />
            <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
              Look
            </button>
          </div>
          <Anchor model={model} />
        </div>
        {model.smallKeys.includes('capture') && (
          <button type="button" class="focus-key" onClick={() => session.openSheet('capture')}>
            Capture
          </button>
        )}
      </header>

      <PlannedNow model={model} />
      <BraceCard model={model} />

      {ways.length > 0 && (
        <div class="brace__ways">
          <SecondaryActions model={model} keys={ways} />
        </div>
      )}

      {state.look.parts.island && (
        <section class="brace__island">
          <IslandScene progress={state.progress} />
          <p class="brace__tally">
            Timber {state.progress.timber} · Stone {state.progress.stone} · Stars {model.island.stars}
          </p>
          <p class="brace__note">{model.island.nextLine}</p>
        </section>
      )}

      <BraceLists model={model} />

      {/* The page has no shared footer and no Full mode to hold Look, so it ends with the same link the header keeps. */}
      <p class="brace__foot">
        <DoneTodayLink session={session} />
        <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </p>
    </div>
  );
}
