import { useRef } from 'preact/hooks';

import { findMiniTask } from '../../core/minitasks.ts';
import type { Task } from '../../core/types.ts';
import { rewardText } from '../format.ts';
import { FeelingScale, OfferedKey } from '../parts.tsx';
import { Tick } from '../Tick.tsx';
import type { FocusSession, SessionState } from '../session.ts';
import { takesPress } from './keys.ts';
import type { CalmModel } from './model.ts';
import { ListLink } from './Step.tsx';

/** What a win says loudest: what it paid, or without the island simply that it is done. */
export function winTitle({ reward, look }: SessionState): string {
  return reward && look.parts.island ? rewardText(reward) : 'Done';
}

/** Shown after a start: what was earned, and the ways on from here that are not the large key. */
export function WinPanel({ model }: { model: CalmModel }) {
  const { state, card, win, island, keepGoing, primary } = model;
  return (
    <div class="focus-win">
      <span class="focus-legend" role="status">
        That counts
      </span>
      <p class="focus-win__reward">{winTitle(state)}</p>
      {state.look.parts.island && (
        <p class="focus-small">
          {state.reward ? `${state.reward.reason}. ` : ''}
          {island.nextLine} It stays built whatever tomorrow is like.
        </p>
      )}
      <WorkedOn model={model} />
      {card?.dreaded && <FeelingScale label="How did it actually feel?" value={win.felt} onChange={win.setFelt} />}
      <label class="focus-legend" for="focus-pick-up">
        Where do you pick this up? (optional)
      </label>
      <input
        id="focus-pick-up"
        class="focus-input"
        type="text"
        value={win.pickUp}
        placeholder="One line for next time"
        autocomplete="off"
        onInput={(event) => win.setPickUp(event.currentTarget.value)}
      />
      <div class="focus-win__ways">
        <OfferedKey action={primary.kind === 'allFinished' ? win.keep : win.finish} />
        {keepGoing && <OfferedKey action={keepGoing} />}
      </div>
    </div>
  );
}

/** For a task with a list: the mini task that was worked on, to be ticked here if the timer ended first, and the way to the rest. */
export function WorkedOn({ model }: { model: CalmModel }) {
  const { session, state, card, worked } = model;
  if (!card || card.task.miniTasks.length === 0 || !state.look.parts.minis) return null;
  const { id, miniTasks } = card.task;
  const place = worked && findMiniTask(card.task, worked.words, worked.index);
  const mini = place === null ? undefined : miniTasks[place];
  return (
    <div class="focus-worked">
      {place !== null && mini && (
        <span class="focus-step">
          <Tick words={mini.text} done={mini.done} onTick={() => void session.minis.tick(id, place, !mini.done)} />
          <span class="focus-step__words">{mini.text}</span>
        </span>
      )}
      <ListLink model={model} />
    </div>
  );
}

/** What was caught on the way, for whoever wants to be rid of a passing thought. Each design has it under all the keys of the win. */
export function CaughtOnTheWay({ session }: { session: FocusSession }) {
  const { caughtOnTheWay } = session;
  if (caughtOnTheWay.length === 0) return null;
  return (
    <section class="focus-caught">
      <h2 class="focus-legend">Caught on the way</h2>
      <ul>
        {caughtOnTheWay.map((task) => (
          <Caught key={session.keyOf(task.id)} task={task} session={session} />
        ))}
      </ul>
    </section>
  );
}

function Caught({ task, session }: { task: Task; session: FocusSession }) {
  // It comes up with the win, or once the assistant has answered, and can come to lie under a finger that is on its way.
  const since = useRef(performance.now()).current;
  const letGo = () => {
    if (takesPress({ since }, performance.now())) void session.letGo(task.id);
  };
  return (
    <li class="focus-caught__line">
      <span class="focus-caught__what">
        <span class="focus-start-of">{task.title}</span>
      </span>
      <button type="button" class="focus-link" aria-label={`Let go of “${task.title}”`} onClick={letGo}>
        Let go
      </button>
    </li>
  );
}
