import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import type { MiniTask, Task } from '../core/types.ts';
import { useOnLeaving } from './leaving.ts';
import { OpenMini, placeOf } from './OpenMini.tsx';
import type { OpenLine } from './OpenMini.tsx';
import { BottomSheet } from './parts.tsx';
import { keepUnsaved, takeUnsaved } from './saving.ts';
import type { FocusSession } from './session.ts';
import { Tick } from './Tick.tsx';

let openings = 0;

/** The mini tasks of a task: ticked, added, reworded, put in another order and taken off. */
export function MinisSheet({ task: drawn, session }: { task: Task; session: FocusSession }) {
  // Asked for here, because the screens are not told of what is saved while it is typed.
  const task = session.subject ?? drawn;
  const { id, miniTasks } = task;
  const [line, setLine] = useState<OpenLine | null>(null);
  const place = line && placeOf(task, line);
  /** The line that was just closed by the keyboard, which goes back to its words. */
  const closed = useRef<number | null>(null);

  // One that could not be saved is open again, at once or the next time. When its mini task is gone from the note, the
  // line closes, and what could not be saved of it can only become a new one.
  useLayoutEffect(() => {
    if (place === null) setLine(null);
    const back = line ? undefined : takeUnsaved<OpenLine>(`line ${id}`);
    if (back && placeOf(task, back) === null) keepUnsaved(session, `new ${id}`, back.typed);
    else if (back) setLine(back);
  });

  return (
    <BottomSheet title={task.title} name={`Mini tasks of ${task.title}`} onClose={() => session.closeSheet()}>
      <div class="minis">
        {miniTasks.length === 0 ? (
          <p>What are the pieces? Small ones are good.</p>
        ) : (
          <List
            miniTasks={miniTasks}
            open={place}
            closed={closed}
            onTick={(index, done) => void session.minis.tick(id, index, done)}
            onOpen={(index, words) => setLine({ number: (openings += 1), index, opened: words, typed: words, words: [words] })}
          >
            {line && place !== null && (
              <OpenMini
                key={line.number}
                id={id}
                session={session}
                line={line}
                setLine={setLine}
                place={place}
                isLast={place === miniTasks.length - 1}
                onClose={() => {
                  closed.current = place;
                  setLine(null);
                }}
              />
            )}
          </List>
        )}
        <AddField id={id} session={session} isFirst={miniTasks.length === 0} onFocus={() => setLine(null)} />
      </div>
    </BottomSheet>
  );
}

/** At the foot, where it stays while the list scrolls. Enter adds and leaves the keyboard here; each line of a pasted list becomes one. */
function AddField({ id, session, isFirst, onFocus }: { id: string; session: FocusSession; isFirst: boolean; onFocus: () => void }) {
  const [typed, setTyped] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  // With nothing on the list yet there is only one thing to do here.
  useLayoutEffect(() => {
    if (isFirst) field.current?.focus();
  }, []);
  // What could not be saved stands here again as soon as nothing new does.
  useLayoutEffect(() => {
    if (!typed) setTyped(takeUnsaved<string>(`new ${id}`) ?? '');
  });

  const add = async () => {
    if (typed.trim() === '') return;
    setTyped('');
    if (!(await session.minis.add(id, [typed]))) keepUnsaved(session, `new ${id}`, typed);
  };
  useOnLeaving(session, () => void add());

  return (
    <form
      class="minis__add"
      onSubmit={(event) => {
        event.preventDefault();
        void add();
      }}
    >
      <textarea
        ref={field}
        data-keyboard
        class="focus-input"
        rows={typed.split('\n').length}
        value={typed}
        aria-label="Add one"
        placeholder="Add one"
        onFocus={onFocus}
        onInput={(event) => setTyped(event.currentTarget.value)}
        onKeyDown={(event) => {
          // While a word is still being composed, Enter only accepts it.
          if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
          event.preventDefault();
          void add();
        }}
      />
      {typed.trim() !== '' && (
        // Pressed without taking the keyboard, so that a phone keeps it up for the next one.
        <button type="submit" class="focus-key" onMouseDown={(event) => event.preventDefault()}>
          Add
        </button>
      )}
    </form>
  );
}

interface ListProps {
  miniTasks: readonly MiniTask[];
  /** Where the open line is, whose fields are the children. */
  open: number | null;
  closed: RefObject<number>;
  onTick: (index: number, done: boolean) => void;
  onOpen: (index: number, words: string) => void;
  children: ComponentChildren;
}

function List({ miniTasks, open, closed, onTick, onOpen, children }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const length = useRef(miniTasks.length);

  const show = (line: Element | null | undefined) => {
    if (list.current && line instanceof HTMLElement) scrollTo(list.current, line);
  };
  useLayoutEffect(() => show(list.current?.querySelector('[data-done=false]')), []);
  useLayoutEffect(() => show(list.current?.children[open ?? -1]), [open]);
  useLayoutEffect(() => {
    if (miniTasks.length > length.current) show(list.current?.lastElementChild);
    length.current = miniTasks.length;
  }, [miniTasks.length]);

  return (
    <ul class="minis__list" ref={list} aria-label="Mini tasks">
      {miniTasks.map((mini, index) => (
        <li key={index === open ? 'open' : index} class="minis__line" data-done={mini.done}>
          <Tick words={mini.text} done={mini.done} onTick={() => onTick(index, !mini.done)} />
          {index === open ? (
            children
          ) : (
            <button
              type="button"
              class="minis__words"
              aria-label={`Change “${mini.text}”`}
              ref={(words) => {
                if (closed.current !== index) return;
                closed.current = null;
                words?.focus();
              }}
              onClick={() => onOpen(index, mini.text)}
            >
              {mini.text}
            </button>
          )}
          {mini.remarks && <p class="focus-small minis__remarks">{mini.remarks.map((remark) => remark.trim()).join('\n')}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Brings a whole line into view inside the list. The browser's own way would move the pane around the sheet as well. */
function scrollTo(list: HTMLElement, { offsetTop, offsetHeight }: HTMLElement): void {
  const below = offsetTop + offsetHeight - list.clientHeight;
  list.scrollTop = Math.min(offsetTop, Math.max(below, list.scrollTop));
}
