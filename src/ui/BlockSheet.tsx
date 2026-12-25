import { useState } from 'preact/hooks';

import type { Block } from '../core/types.ts';
import { useSession } from './calm/model.ts';
import { slotText } from './dayformat.ts';
import { DayChoice, LengthChoice, TimeField } from './dayparts.tsx';
import { BottomSheet } from './parts.tsx';
import { takeUnsaved, useSaving } from './saving.ts';
import type { FocusSession, Slot } from './session.ts';

const nameOf = ({ day, time, taskId }: Block) => `block ${day} ${time} ${taskId}`;

/** Time set aside for a task: the way to its card, and what can be changed about it. What is changed is saved without being asked. */
export function BlockSheet({ block, session }: { block: Block; session: FocusSession }) {
  const { today, tasks, look } = useSession(session);
  const { taskId, ...opened } = block;
  const title = tasks.find((task) => task.id === taskId)?.title ?? taskId;
  const [chosen, setChosen] = useState(() => takeUnsaved<Slot>(nameOf(block)) ?? opened);
  const choose = (part: Partial<Slot>) => setChosen({ ...chosen, ...part });
  // An emptied time field says nothing, so the block keeps the time it had.
  const wanted = { ...chosen, time: chosen.time || opened.time };
  const { takeAway } = useSaving(session, {
    opened,
    held: wanted,
    save: (from, to) => session.day.moveBlock({ ...from, taskId }, to),
    tell: (saved) => session.day.sayPlanned({ ...saved, taskId }),
    toKeep: (saved) => [nameOf({ ...saved, taskId }), wanted],
  });
  const takeOff = () => takeAway(async (saved) => session.day.removeBlock({ ...(await saved), taskId }));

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
        {look.parts.length && (
          <LengthChoice
            chosen={chosen.minutes}
            onChoose={(minutes) => choose({ minutes })}
            onType={(minutes) => choose({ minutes: minutes ?? opened.minutes })}
          />
        )}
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
