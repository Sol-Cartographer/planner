import { useState } from 'preact/hooks';

import type { RunCard } from '../core/types.ts';
import { isOnlyALook, namedHardStop } from './calm/model.ts';
import { minutesText, progressText } from './format.ts';
import { Module, Title } from './fullparts.tsx';
import { onTheClock } from './ontheclock.ts';
import { RUN_CARD_WORDS, runCardOffer } from './runcards.ts';
import type { FocusSession, SessionState } from './session.ts';

const ROLE_LABEL: Record<RunCard['role'], string> = { warmUp: 'Warm-up', main: 'Main', bonus: 'Bonus' };

/** What today holds: the run, and everything with a time. */
export function FullToday({ state, session, hardStop }: { state: SessionState; session: FocusSession; hardStop: string }) {
  return (
    <div class="full__today">
      <RunModule state={state} session={session} />
      <ClockModule state={state} session={session} hardStop={hardStop} />
    </div>
  );
}

/** Today's cards. What each one offers is decided by `runCardOffer`; this only draws it. */
function RunModule({ state, session }: { state: SessionState; session: FocusSession }) {
  const { parts } = state.look;
  const sizedBy = parts.energy ? 'Sized by today’s energy. ' : '';
  return (
    <Module title="Today's run" note={`${sizedBy}Nothing else is asked of today.`}>
      {state.run.length === 0 ? (
        <p class="focus-small">Nothing is waiting. Catch a thought and it becomes your first card.</p>
      ) : (
        <div class="full__cards">
          {state.run.map((card, index) => (
            <article class="full__card" data-current={index === state.position} data-done={index < state.position}>
              <span class="focus-legend">
                {index + 1} · {ROLE_LABEL[card.role]} · {minutesText(card.seconds)}
              </span>
              <h3 class="full__card-title">
                <Title task={card.task} session={session} />
              </h3>
              <p class="full__card-step">{card.step}</p>
              {parts.minis && card.task.miniTasks.length > 0 && <p class="focus-small">{progressText(card.task)}</p>}
              {isOnlyALook(card) && (
                <p class="focus-small full__flag">
                  <span class="focus-brand__lamp" aria-hidden="true" />
                  It keeps slipping, so today it is only a look.
                </p>
              )}
              <RunCardOffered index={index} state={state} session={session} />
            </article>
          ))}
        </div>
      )}
    </Module>
  );
}

/**
 * The foot of a run card: the key that opens it, the key that leads back to it in Calm while its
 * timer, win or question is waiting there, the plain words for a card already dealt with, or
 * nothing. A key is drawn only when it can do something.
 */
function RunCardOffered({ index, state, session }: { index: number; state: SessionState; session: FocusSession }) {
  const offer = runCardOffer(state, index);
  const current = index === state.position;
  switch (offer) {
    case 'open':
      return (
        <button type="button" class={`focus-key ${current ? 'focus-key--accent' : ''}`} onClick={() => session.show(index)}>
          {RUN_CARD_WORDS.open}
        </button>
      );
    case 'backToIt':
      return (
        <button type="button" class="focus-key focus-key--accent" onClick={() => session.setMode('calm')}>
          {RUN_CARD_WORDS.backToIt}
        </button>
      );
    case 'done':
      return <p class="focus-small full__card-done">{RUN_CARD_WORDS.done}</p>;
    case 'none':
      return null;
  }
}

/**
 * Everything with a time today, and the form that adds to it. Both fields are required, so pressing
 * Add with one of them empty is answered by the browser pointing at it, not by silence. What it is
 * comes first and has a line to itself; beside the time field its placeholder was cut off.
 */
function ClockModule({ state, session, hardStop }: { state: SessionState; session: FocusSession; hardStop: string }) {
  const [time, setTime] = useState('');
  const [title, setTitle] = useState('');
  const add = async (event: Event) => {
    event.preventDefault();
    if (await session.day.addAppointment({ day: state.today, time, title, minutes: null })) {
      setTime('');
      setTitle('');
    }
  };

  const stop = namedHardStop(state, hardStop);
  const lines = [...onTheClock(session), ...(stop ? [{ time: stop, title: 'Hard stop', kind: '' }] : [])];
  lines.sort((a, b) => a.time.localeCompare(b.time));

  return (
    <Module title="On the clock" note="What has a time today." glass>
      {lines.length === 0 ? (
        <p class="focus-small">Nothing has a time yet.</p>
      ) : (
        <ul class="full__list full__clock">
          {lines.map((line) => (
            <li class="full__time-row">
              <span class="full__time">{line.time}</span>
              <span>{line.title}</span>
              <span class="focus-small full__kind">{line.kind}</span>
            </li>
          ))}
        </ul>
      )}
      <form class="full__add-time" onSubmit={(event) => void add(event)}>
        <input
          class="focus-input"
          type="text"
          aria-label="What it is"
          placeholder="Add something for today"
          autocomplete="off"
          required
          value={title}
          onInput={(event) => setTitle(event.currentTarget.value)}
        />
        <input
          class="focus-input"
          type="time"
          aria-label="Time"
          required
          value={time}
          onInput={(event) => setTime(event.currentTarget.value)}
        />
        <button type="submit" class="focus-key">
          Add
        </button>
      </form>
      <p class="focus-small">You get a reminder ten minutes before your own appointments, while Obsidian is open.</p>
      {state.look.parts.day && (
        <button type="button" class="focus-link full__whole-day" onClick={() => session.setMode('day')}>
          See the whole day
        </button>
      )}
    </Module>
  );
}
