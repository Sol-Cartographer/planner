import { useRef, useState } from 'preact/hooks';

import { sameBlock } from '../core/blocks.ts';
import type { Block } from '../core/types.ts';
import { useSession } from './calm/model.ts';
import { slotText } from './dayformat.ts';
import { DayChoice, LengthChoice, TimeField } from './dayparts.tsx';
import { useOnLeaving } from './leaving.ts';
import { BottomSheet } from './parts.tsx';
import type { FocusSession } from './session.ts';

/** Changes that could not be saved when the sheet closed, by block. They stand in it again the next time it is open. */
const unsaved = new Map<string, Block>();

/** Time set aside for a task: the way to its card, and what can be changed about it. What was changed is saved when the sheet goes. */
export function BlockSheet({ block, session }: { block: Block; session: FocusSession }) {
  const { today, tasks, look } = useSession(session);
  const title = tasks.find((task) => task.id === block.taskId)?.title ?? block.taskId;
  const name = `${block.day} ${block.time} ${block.taskId}`;
  const [chosen, setChosen] = useState(unsaved.get(name) ?? block);
  const choose = (part: Partial<Block>) => setChosen({ ...chosen, ...part });
  // An emptied time field says nothing, so the block keeps the time it had.
  const wanted = { ...chosen, time: chosen.time || block.time };

  const isTakenOff = useRef(false);
  useOnLeaving(session, () => {
    if (isTakenOff.current) return;
    unsaved.delete(name);
    if (sameBlock(wanted, block)) return;
    void session.day.moveBlock(block, wanted).then((isSaved) => {
      if (!isSaved) unsaved.set(name, wanted);
    });
  });
  const takeOff = async () => {
    isTakenOff.current = true;
    await session.day.removeBlock(block);
    // Only when that could not be saved is the sheet still here, and then what is in it counts again.
    isTakenOff.current = false;
  };

  return (
    <BottomSheet title={title} name={`Planned: ${title}`} hasDone onClose={() => session.closeSheet()}>
      <div class="focus-edit">
        <div class="day-block">
          <p>{slotText(wanted, today)}</p>
          {session.canShowCard(block.taskId) && (
            <button type="button" class="focus-key" onClick={() => session.showCard(block.taskId)}>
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
