import type { OfferedAction } from './calm/model.ts';
import { isDayOver } from './dayformat.ts';
import type { FocusSession, SessionState } from './session.ts';

/** The one thing Focus offers to do with the day, or in its place what has just been done there. */
export function DayOffer({ state, session }: { state: SessionState; session: FocusSession }) {
  const offer = state.dayLine ? null : offerFor(state, session);
  return (
    <>
      <p class="day__line" role="status">
        {state.dayLine}
      </p>
      {offer && (
        <div class="day__offer">
          <button type="button" class="focus-key" onClick={offer.run}>
            {offer.label}
          </button>
          <p class="focus-small">{offer.hint}</p>
        </div>
      )}
    </>
  );
}

function offerFor({ dayShown, today, minute }: SessionState, { day }: FocusSession): OfferedAction | null {
  if (day.canPlanForMe) {
    const what = dayShown === today ? 'Today’s cards go' : 'Something from your list goes';
    return { label: 'Plan it for me', hint: `${what} into the free time. You can change all of it.`, run: () => void day.planForMe() };
  }
  // In the evening, with nothing left of the day, there is nothing to start afresh.
  if (day.canPlanAgain && !isDayOver(day.rows(), minute)) {
    return { label: 'Plan again from now', hint: 'A fresh start for the rest of the day.', run: () => void day.planAgain() };
  }
  return null;
}
