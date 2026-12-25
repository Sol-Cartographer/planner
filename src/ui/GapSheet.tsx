import { spanText } from '../core/anchor.ts';
import { timeOf } from '../core/dayplan.ts';
import { useSession } from './calm/model.ts';
import { dayName } from './dayformat.ts';
import { plannedText } from './format.ts';
import { gapChoices } from './gapchoices.ts';
import type { GapChoice } from './gapchoices.ts';
import { ShowMore, useShown } from './lists.tsx';
import { BottomSheet } from './parts.tsx';
import type { FocusSession, Gap } from './session.ts';

/** A free time looking for a task. One tap plans the task at its start. */
export function GapSheet({ gap, session }: { gap: Gap; session: FocusSession }) {
  const state = useSession(session);
  const { shown, showMore } = useShown();
  const { cards, others, hasMore } = gapChoices(state, gap, shown);
  const draw = (choice: GapChoice) => <Choice key={choice.task.id} choice={choice} session={session} />;

  return (
    <BottomSheet title={`${dayName(gap.day, state.today)}, free from ${timeOf(gap.start)}`} onClose={() => session.closeSheet()}>
      <p class="focus-small">
        {spanText(gap.end - gap.start)}, until {timeOf(gap.end)}. What would you like to do then?
      </p>
      {cards.length > 0 && <div class="day-tasks">{cards.map(draw)}</div>}
      {others.length > 0 && (
        <div class="day-tasks">
          {cards.length > 0 && <span class="focus-legend">Also on your list</span>}
          {others.map(draw)}
        </div>
      )}
      {hasMore && <ShowMore onPress={showMore} />}
      {cards.length + others.length === 0 && <p>There is nothing to put here. It can stay free.</p>}
    </BottomSheet>
  );
}

function Choice({ choice: { task, block }, session }: { choice: GapChoice; session: FocusSession }) {
  const { today, look } = session.getState();
  const planned = session.day.nextBlock(task.id);
  return (
    <button type="button" class="focus-key day-task" onClick={() => void session.day.plan(task.id, block)}>
      <span class="day-task__name">
        {task.title}
        {planned && <span class="day-task__note">{plannedText(planned, today)}</span>}
      </span>
      {look.parts.length && task.minutes !== null && <span class="day-task__length">{spanText(block.minutes)}</span>}
    </button>
  );
}
