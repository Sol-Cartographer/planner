import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';

import { isOpen } from '../../core/rank.ts';
import type { Task } from '../../core/types.ts';
import { noteName } from '../format.ts';
import { Line } from '../lists.tsx';
import { onTheClock } from '../ontheclock.ts';
import { EnergyPicker, OfferedKey, SecondaryActions } from '../parts.tsx';
import { IslandScene } from '../scenes.tsx';
import { Brand, Face, Footer } from './Face.tsx';
import { DayLink, PlannedNow } from './lines.tsx';
import type { CalmModel } from './model.ts';

/** How many tasks "From your notes" lists. It is a way back into the notes, not a second task list. */
const NOTES_SHOWN = 5;

/**
 * Folio (Fable): a single typeset page. Nothing is raised or floating;
 * hierarchy comes from type, hairline rules and whitespace. The first spread
 * is one sentence and one bar to press, and the rule under the masthead fills
 * with colour while the timer runs, so the page's underline is the clock.
 *
 * Folio has no mode switch. The page simply continues below the first spread
 * with the rest of the day, the island and the notes, each as a ruled section
 * that is left out when it has nothing to show.
 *
 * The Day and Look are at the right end of the masthead, on screen the moment
 * the page opens. Look is in the footer too, but that is a screen or more down,
 * and someone who does not like the design they landed in must not have to hunt.
 */
export function Folio({ model }: { model: CalmModel }) {
  const { state, session, primary, island } = model;
  const { progress } = state;
  const { parts } = state.look;
  const running = state.phase === 'running';
  // Jumping to another card drops a running timer or an unanswered win, so the later cards wait until this one is at rest.
  const atRest = state.phase === 'card';
  const page = useRef<HTMLDivElement>(null);
  const firstLater = state.position + 1;
  const later = state.run.slice(firstLater);
  const clock = onTheClock(session);
  const fromNotes = session.isInObsidian ? state.tasks.filter(isOpenFromNote).slice(0, NOTES_SHOWN) : [];

  // A later card is chosen from below the first spread, so the page goes back up to where it is now shown.
  const showLater = (position: number) => {
    session.show(position);
    page.current?.scrollIntoView({ block: 'start' });
  };

  return (
    <div class="folio" ref={page}>
      <div class="folio__spread">
        <header class="folio__masthead">
          <Brand />
          <div class="folio__masthead-end">
            {parts.island && (
              // The spaces inside each half do not break, so a narrow masthead folds the tally at the dot and nowhere else.
              <span class="focus-legend folio__tally">
                Timber&nbsp;{progress.timber}&nbsp;· Stone&nbsp;{progress.stone}
              </span>
            )}
            <DayLink model={model} />
            <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
              Look
            </button>
          </div>
        </header>

        <div class="folio__rule" aria-hidden="true">
          {running && model.showLine && <div class="folio__progress" style={{ width: `${model.elapsed * 100}%` }} />}
        </div>

        <PlannedNow model={model} />

        <div class="folio__body">
          <section class="folio__card">
            <Face model={model} clockIn="body" />
          </section>

          <div class="folio__side">
            <button type="button" class="folio__primary" onClick={primary.run}>
              <span class="folio__primary-label">{primary.label}</span>
              <span class="focus-legend">{primary.hint}</span>
            </button>
            {model.notYet && <OfferedKey action={model.notYet} />}

            <SecondaryActions model={model} />

            {parts.energy && (
              <div class="folio__energy">
                <span class="focus-legend">Energy today</span>
                <EnergyPicker energy={progress.energy} onChange={(energy) => void session.setEnergy(energy)} />
              </div>
            )}
          </div>
        </div>
      </div>

      <div class="folio__sections">
        {later.length > 0 && (
          <Section title="Later today">
            <ul class="folio__lines">
              {later.map((card, offset) => (
                <li>
                  <Line class="folio__later" onPress={atRest ? () => showLater(firstLater + offset) : null}>
                    <span>{card.task.title}</span>
                    <span class="focus-small">{card.step}</span>
                  </Line>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {clock.length > 0 && (
          <Section title="On the clock">
            <ul class="folio__lines">
              {clock.map(({ time, title, kind }) => (
                <li class="folio__line">
                  <span class="folio__time">{time}</span>
                  <span>{title}</span>
                  <span class="focus-small folio__kind">{kind}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {/* Drawn also when nothing is built: the camp fire is always lit, and there is always a next line. */}
        {parts.island && (
          <Section title="The island">
            <IslandScene structures={island.structures} stars={island.stars} />
            <p class="focus-small">{island.nextLine}</p>
          </Section>
        )}

        {fromNotes.length > 0 && (
          <Section title="From your notes">
            <ul class="folio__lines">
              {fromNotes.map((task) => (
                <li class="folio__line">
                  <span>{task.title}</span>
                  <button type="button" class="focus-link" onClick={() => session.openSource(task)}>
                    from {noteName(task.source)}
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>

      <Footer model={model}>
        <button type="button" class="focus-link" onClick={() => session.openSheet('look')}>
          Look
        </button>
      </Footer>
    </div>
  );
}

/** One ruled section of the page below the first spread: a small heading over plain lines. */
function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="folio__section">
      <h2 class="focus-legend">{title}</h2>
      {children}
    </section>
  );
}

/** Still to do, and sent here from a note that can be opened again. */
function isOpenFromNote(task: Task): task is Task & { source: string } {
  return isOpen(task) && task.source !== null;
}
