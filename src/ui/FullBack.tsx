import { dreadRecord } from '../core/dread.ts';
import { nextStage, stars, structures } from '../core/island.ts';
import { LIST_LIMIT, Module } from './fullparts.tsx';
import { IslandScene } from './scenes.tsx';
import type { SessionState } from './session.ts';

/** Looking back: how dreaded tasks really felt, and what has been built. */
export function FullBack({ state }: { state: SessionState }) {
  return (
    <div class="full__back">
      <FeltModule state={state} />
      {state.look.parts.island && <IslandModule state={state} />}
    </div>
  );
}

function FeltModule({ state }: { state: SessionState }) {
  const record = dreadRecord(state.tasks, LIST_LIMIT);
  return (
    <Module title="How it really felt" note="What you expected against what it was, out of 10.">
      {record.entries.length === 0 ? (
        <p class="focus-small">It fills in as you face things you were dreading.</p>
      ) : (
        <div class="full__felt">
          {record.entries.map((entry) => (
            <div class="full__felt-row">
              <span class="full__strong">{entry.title}</span>
              <Bar label="Expected" value={entry.expected} />
              <Bar label="Felt" value={entry.felt} accent />
            </div>
          ))}
          <p class="focus-small">
            Across these you expected {record.averageExpected} and it felt like {record.averageFelt}.
          </p>
        </div>
      )}
    </Module>
  );
}

function Bar({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div class="full__bar" role="img" aria-label={`${label}: ${value} out of 10`}>
      <span class="focus-legend">{label}</span>
      <div class="full__bar-track">
        <div class="full__bar-fill" data-accent={accent} style={{ width: `${value * 10}%` }} />
      </div>
      <span class="full__bar-value">{value}</span>
    </div>
  );
}

function IslandModule({ state }: { state: SessionState }) {
  const next = nextStage(state.progress.timber);
  return (
    <Module title="The island" note={`Timber ${state.progress.timber} · Stone ${state.progress.stone}`} glass>
      <IslandScene structures={structures(state.progress.timber)} stars={stars(state.progress.stone)} />
      <p class="focus-small">
        {next ? `${next.timberNeeded} timber to the next part of the ${next.structure.name.toLowerCase()}. ` : ''}
        Nothing here decays. A quiet week just leaves the fire lit.
      </p>
    </Module>
  );
}
