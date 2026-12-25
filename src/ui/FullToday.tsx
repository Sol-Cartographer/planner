import { HEADS_UP_MINUTES } from '../core/alerts.ts';
import { isDoneOn } from '../core/rank.ts';
import type { RunCard } from '../core/types.ts';
import { AddAppointment } from './AddAppointment.tsx';
import { isOnlyALook, namedHardStop } from './calm/model.ts';
import { DoneTodayList } from './DoneToday.tsx';
import { minutesText, progressText } from './format.ts';
import { Module, Title } from './fullparts.tsx';
import { onTheClock } from './ontheclock.ts';
import { RUN_CARD_WORDS, runCardOffer } from './runcards.ts';
import type { FocusSession, SessionState } from './session.ts';

const ROLE_LABEL: Record<RunCard['role'], string> = { warmUp: 'Warm-up', main: 'Main', bonus: 'Bonus' };

/** What today holds: the run, everything with a time, and what is done. */
export function FullToday({ state, session, hardStop }: { state: SessionState; session: FocusSession; hardStop: string }) {
  return (
    <div class="full__today">
      <RunModule state={state} session={session} />
      <ClockModule state={state} session={session} hardStop={hardStop} />
      {session.doneToday.length > 0 && (
        <Module title="Done today">
          <DoneTodayList session={session} />
        </Module>
      )}
    </div>
  );
}

/** Today's cards. What each one offers is decided by `runCardOffer`; this only draws it. */
function RunModule({ state, session }: { state: SessionState; session: FocusSession }) {
  const { parts } = state.look;
  const sizedBy = parts.energy ? 'Sized by today’s energy. ' : '';
  return (
    <Module title="Today’s run" note={`${sizedBy}Nothing else is asked of today.`}>
      {state.run.length === 0 ? (
        <p class="focus-small">Nothing is waiting. Catch a thought and it becomes your first card.</p>
      ) : (
        <div class="full__cards">
          {state.run.map((card, index) => (
            <article class="full__card" data-current={index === state.position} data-done={index < state.position}>
              <span class="focus-legend">
                {index + 1} · {ROLE_LABEL[card.role]} · {minutesText(session.startSeconds(card))}
              </span>
              <h3 class="full__card-title">
                {isDoneOn(card.task, state.today) ? (
                  <span class="full__strong">{card.task.title}</span>
                ) : (
                  <Title task={card.task} session={session} />
                )}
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

/** Everything with a time today, and the form that adds to it. */
function ClockModule({ state, session, hardStop }: { state: SessionState; session: FocusSession; hardStop: string }) {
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
      <AddAppointment day={state.today} today={state.today} session={session} />
      <p class="focus-small">
        {session.aboutReminders ?? `You get a reminder ${HEADS_UP_MINUTES} minutes before your own appointments, while Obsidian is open.`}
      </p>
      {state.look.parts.day && (
        <button type="button" class="focus-link full__whole-day" onClick={() => session.setMode('day')}>
          See the whole day
        </button>
      )}
    </Module>
  );
}
