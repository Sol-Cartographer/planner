import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

import { COMPANY_NAMES } from '../ai/provider.ts';
import type { ProviderId } from '../ai/provider.ts';
import { newTask } from '../core/tasks.ts';
import type { HeapWay } from '../settings.ts';
import { useSettled } from './calm/hooks.ts';
import { Choices } from './choices.tsx';
import { factsSaid } from './format.ts';
import { GrowingField } from './GrowingField.tsx';
import { BottomSheet } from './parts.tsx';
import type { FocusSession, Found } from './session.ts';
import { Tick } from './Tick.tsx';

const WAY_NAMES: Record<HeapWay, string> = { suggest: 'Suggest', doIt: 'Do it for me' };
const WAYS = Object.keys(WAY_NAMES) as HeapWay[];

/** "Empty your head": one large field for everything at once, and then the tasks that were found in it. */
export function HeapSheet({ session }: { session: FocusSession }) {
  const { isChoosing, line } = session.getState().heap;
  return (
    <BottomSheet title="Empty your head" onClose={() => session.closeSheet()}>
      {isChoosing ? <FoundTasks session={session} /> : <HeapField session={session} />}
      <div class="focus-edit__foot heap__foot">
        <p class="focus-small" role="status">
          {line}
        </p>
        <LargeKey session={session} />
        {isChoosing && (
          <button type="button" class="focus-link" onClick={() => session.backToHeap()}>
            Back to the text
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

/** One key for both, so that the keyboard stays on it. It is not there while there is nothing to sort or to add. */
function LargeKey({ session }: { session: FocusSession }) {
  const { text, found, isChoosing, isBusy } = session.getState().heap;
  const count = found.filter(({ isTicked }) => isTicked).length;
  const isThere = isChoosing ? count > 0 : text.trim() !== '';
  const settled = useSettled(isThere ? (isChoosing ? 'add' : 'sort') : null);
  if (!isThere) return null;
  const press = settled(() => void (isChoosing ? session.addFound() : session.sortHeap()));
  const label = isChoosing ? `Add ${count} ${count === 1 ? 'task' : 'tasks'}` : 'Sort it';
  return (
    <button type="button" class="focus-key focus-key--accent" aria-disabled={isBusy} onClick={press}>
      {isBusy ? (isChoosing ? 'Adding…' : 'Sorting…') : label}
    </button>
  );
}

function HeapField({ session }: { session: FocusSession }) {
  const { text } = session.getState().heap;
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => field.current?.focus(), []);
  return (
    <>
      <div class="focus-growing heap__field">
        <textarea
          ref={field}
          class="focus-input"
          aria-label="Everything on your mind"
          placeholder="Everything on your mind, in any order"
          value={text}
          onInput={(event) => session.typeInHeap(event.currentTarget.value)}
        />
        {/* Gives the field its height, as in `GrowingField`. A line break at the very end counts only with something behind it. */}
        <div class="focus-input" aria-hidden="true">
          {`${text}\n`}
        </div>
      </div>
      <Choices options={WAYS} chosen={session.heapWay} name={(way) => WAY_NAMES[way]} least={120} onChoose={(way) => session.chooseHeapWay(way)} />
      <p class="focus-small">{whoSorts(session.heapReader)}</p>
    </>
  );
}

function whoSorts(reader: ProviderId | null): string {
  if (reader === null || reader === 'none') return 'Each line becomes a task.';
  return reader === 'local' ? 'The model on your own machine sorts this.' : `${COMPANY_NAMES[reader]} sorts this, with your key.`;
}

function FoundTasks({ session }: { session: FocusSession }) {
  const list = useRef<HTMLUListElement>(null);
  useTopOfSheet(list);
  return (
    <ul ref={list} aria-label="Tasks from what you wrote">
      {session.getState().heap.found.map((found, place) => (
        <FoundTask key={place} found={found} place={place} session={session} />
      ))}
    </ul>
  );
}

function FoundTask({ found, place, session }: { found: Found; place: number; session: FocusSession }) {
  const { task, title, isTicked } = found;
  const { look, today } = session.getState();
  const id = `focus-found-${place}`;
  const about = [task.step?.replace(/\.$/, ''), ...factsSaid(newTask(task, '', today), look.parts, today)].filter(Boolean).join(' · ');
  return (
    <li class="heap__task">
      <Tick words={title} done={isTicked} onTick={() => session.changeFound(place, { isTicked: !isTicked })} />
      <div>
        <label class="focus-aloud" for={id}>
          Title
        </label>
        <GrowingField id={id} words={title} onType={(words) => session.changeFound(place, { title: words })} />
        {about !== '' && <p class="focus-small">{about}</p>}
      </div>
    </li>
  );
}

/** The text can have been scrolled far down when the tasks take its place. */
function useTopOfSheet(inside: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const panel = inside.current?.closest('.focus-sheet__panel');
    if (panel) panel.scrollTop = 0;
  }, []);
}
