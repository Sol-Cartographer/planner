import type { SessionState } from './session.ts';

/**
 * What a card of today's run offers in Full mode.
 *
 * Opening a card brings it to the front as a waiting card, which would stop a running timer and
 * drop an unanswered win or question without a word. So while the card in hand is not at rest,
 * the only key is the way back to it, on that card; the cards after it offer nothing until it is.
 * A card already dealt with offers nothing either, and says so in words, not on a dead key.
 */
export type RunCardOffer = 'open' | 'backToIt' | 'done' | 'none';

export function runCardOffer(state: Pick<SessionState, 'phase' | 'position'>, index: number): RunCardOffer {
  if (index < state.position) return 'done';
  if (state.phase === 'card') return 'open';
  return index === state.position ? 'backToIt' : 'none';
}

/** The words for each offer that has any. "Back to it" promises only a return: nothing about the timer or the question changes. */
export const RUN_CARD_WORDS: Record<Exclude<RunCardOffer, 'none'>, string> = {
  open: 'Open',
  backToIt: 'Back to it',
  done: 'Done for today',
};
