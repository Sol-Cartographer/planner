import { useState } from 'preact/hooks';

import { minuteOfDay } from '../core/alerts.ts';
import { whenWords } from '../core/dates.ts';
import { MINUTES_PER_DAY, SHORTEST_BLOCK_MINUTES, blockMinutes } from '../core/dayplan.ts';
import type { Task } from '../core/types.ts';
import { useSession } from './calm/model.ts';
import { Group } from './choices.tsx';
import { noRoomLine } from './dayformat.ts';
import { DayChoice, LengthChoice, TimeField } from './dayparts.tsx';
import { BottomSheet } from './parts.tsx';
import { useAfterTyping } from './saving.ts';
import type { FocusSession } from './session.ts';

/** A task looking for a time. One tap on a start plans it. */
export function PlanSheet({ task, session, hardStop }: { task: Task; session: FocusSession; hardStop: string }) {
  const { today, minute, look } = useSession(session);
  const [day, setDay] = useState(today);
  const [minutes, setMinutes] = useState(() => blockMinutes(task));
  const [time, setTime] = useState('');
  // The starts wait for the end of a number that is typed, or they would jump about with half of it.
  const [fitted, setFitted] = useState(minutes);
  useAfterTyping(minutes, () => setFitted(minutes));

  const starts = session.day.starts(day, fitted);
  const fitsShorter = session.day.starts(day, SHORTEST_BLOCK_MINUTES).length > 0;
  const isPastStop = day === today && minute >= (minuteOfDay(hardStop) ?? MINUTES_PER_DAY);
  const chooseLength = (chosen: number) => {
    setMinutes(chosen);
    setFitted(chosen);
  };
  const plan = (start: string) => void session.day.plan(task.id, { day, time: start, minutes });
  // Pressed before a number is typed to its end, a start was offered for the last length and can be too late for this one.
  const planOffered = (start: string) => {
    if (session.day.hasRoom({ day, time: start, minutes })) plan(start);
    else setFitted(minutes);
  };
  const planTyped = (event: Event) => {
    event.preventDefault();
    plan(time);
  };

  return (
    <BottomSheet title={task.title} name={`Plan ${task.title}`} onClose={() => session.closeSheet()}>
      <DayChoice chosen={day} today={today} onChoose={setDay} />
      {look.parts.length && (
        <LengthChoice chosen={minutes} onChoose={chooseLength} onType={(typed) => setMinutes(typed ?? blockMinutes(task))} />
      )}

      {starts.length === 0 && <p>{noRoomLine(whenWords(day, today), { fitsShorter, stop: isPastStop ? hardStop : null })}</p>}
      {starts.length > 0 && (
        <Group label="Plan it for">
          <div class="day-starts">
            {starts.map((start) => (
              <button key={start} type="button" class="focus-key" onClick={() => planOffered(start)}>
                {start}
              </button>
            ))}
          </div>
        </Group>
      )}

      <form onSubmit={planTyped}>
        <TimeField id="focus-plan-time" label="Or another time" time={time} required onChange={setTime}>
          <button type="submit" class="focus-key">
            Plan it
          </button>
        </TimeField>
      </form>
    </BottomSheet>
  );
}
