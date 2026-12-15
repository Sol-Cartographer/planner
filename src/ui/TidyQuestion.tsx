import type { TidyOffer } from '../core/tidy.ts';
import { tidyQuestion } from './format.ts';

const TIDIED = 'Tidied. Nothing was deleted.';

/**
 * The one question Focus asks before it moves notes that were there before the tidy: what would
 * move, how many, and that nothing is deleted. It is a quiet block at the top of the page, not an
 * alert, and scrolls away with the page, so it never covers the card or its keys.
 */
export function TidyQuestion({ offer, onYes, onLater }: { offer: TidyOffer; onYes: () => void; onLater: () => void }) {
  return (
    <section class="focus-tidy" aria-labelledby="focus-tidy-title">
      <div class="focus-tidy__words">
        <h2 class="focus-tidy__title" id="focus-tidy-title">
          Tidy the Focus folder?
        </h2>
        <p class="focus-small">{tidyQuestion(offer)}</p>
      </div>
      <div class="focus-tidy__keys">
        <button type="button" class="focus-key" onClick={onYes}>
          Yes, tidy
        </button>
        <button type="button" class="focus-link" onClick={onLater}>
          Not now
        </button>
      </div>
    </section>
  );
}

/**
 * What takes the question's place once a yes has been carried out: one line, in the same column
 * and the same colour as the question's sentence, with nothing to press. Every design and Full
 * show it here, because Full has no status line to say it on.
 */
export function TidiedLine() {
  return (
    <div class="focus-tidy" role="status">
      <p class="focus-small">{TIDIED}</p>
    </div>
  );
}
