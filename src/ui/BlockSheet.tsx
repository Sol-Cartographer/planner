import { useLayoutEffect, useMemo, useState } from 'preact/hooks';

import type { Block } from '../core/types.ts';
import { useSession } from './calm/model.ts';
import { slotText } from './dayformat.ts';
import { DayChoice, LengthChoice, TimeField } from './dayparts.tsx';
import { BottomSheet } from './parts.tsx';
import { useSaving } from './saving.ts';
import type { FocusSession, Slot } from './session.ts';

/** Changes that could not be saved when the sheet closed, by block. They stand in it again the next time it is open. */
const unsaved = new Map<string, Slot>();

const nameOf = ({ day, time, taskId }: Block) => `${day} ${time} ${taskId}`;

/** Time set aside for a task: the way to its card, and what can be changed about it. What is changed is saved without being asked. */
export function BlockSheet({ block, session }: { block: Block; session: FocusSession }) {
  const { today, tasks, look } = useSession(session);
  const { taskId } = block;
  const title = tasks.find((task) => task.id === taskId)?.title ?? taskId;
  const opened: Slot = { day: block.day, time: block.time, minutes: block.minutes };
  const [chosen, setChosen] = useState(unsaved.get(nameOf(block)) ?? opened);
  const choose = (part: Partial<Slot>) => setChosen({ ...chosen, ...part });
  // An emptied time field says nothing, so the block keeps the time it had.
  const wanted = useMemo(() => ({ ...chosen, time: chosen.time || opened.time }), [chosen]);

  // Stands before the last saving below, which then keeps what it could not save for the next time.
  useLayoutEffect(() => () => void unsaved.delete(nameOf(block)), []);
  const { takeAway } = useSaving(session, opened, wanted, async (from, to, isChoosing) => {
    const now = { ...from, taskId };
    const isSaved = await session.day.moveBlock(now, to, isChoosing);
    if (!isSaved && !isChoosing) unsaved.set(nameOf(now), to);
    return isSaved;
  });

  const takeOff = () => takeAway(async (lastSaved) => session.day.removeBlock({ ...(await lastSaved()), taskId }));

  return (
    <BottomSheet title={title} name={`Planned: ${title}`} hasDone onClose={() => session.closeSheet()}>
      <div class="focus-edit">
        <div class="day-block">
          <p>{slotText(wanted, today)}</p>
          {session.canShowCard(taskId) && (
            <button type="button" class="focus-key" onClick={() => session.showCard(taskId)}>
              Show this card
            </button>
          )}
        </div>
        <TimeField id="focus-block-time" label="Start" time={chosen.time} onChange={(time) => choose({ time })} />
        {look.parts.length && <LengthChoice chosen={chosen.minutes} onChoose={(minutes) => choose({ minutes })} />}
        <DayChoice chosen={chosen.day} today={today} onChoose={(day) => choose({ day })} />
        <p class="focus-edit__let-go">
          <button type="button" class="focus-link" onClick={() => void takeOff()}>
            Take it off the plan
          </button>
          <span class="focus-small">The task stays on your list.</span>
        </p>
        <div class="focus-edit__foot">
          <button type="button" class="focus-key focus-key--accent" onClick={() => session.closeSheet()}>
            Done
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
