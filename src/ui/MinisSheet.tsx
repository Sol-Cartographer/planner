import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { findMiniTask } from '../core/minitasks.ts';
import type { MiniTask, Task } from '../core/types.ts';
import { useOnLeaving } from './leaving.ts';
import { BottomSheet } from './parts.tsx';
import type { FocusSession } from './session.ts';
import { Tick } from './Tick.tsx';

/** A line that is open to be changed: where it stood, the words it had there, and what is in its field. */
interface OpenLine {
  index: number;
  words: string;
  typed: string;
}

/** What could not be saved when the sheet closed, by task. The next time it is open it is there again. */
const unsaved = new Map<string, { adding: string; line: OpenLine | null }>();

/** The mini tasks of a task: ticked, added, reworded, put in another order and taken off. */
export function MinisSheet({ task, session }: { task: Task; session: FocusSession }) {
  const { id, miniTasks } = task;
  const [adding, setAdding] = useState(unsaved.get(id)?.adding ?? '');
  const [line, setLine] = useState(unsaved.get(id)?.line ?? null);
  const isUp = useRef(true);
  // Stands before the last saving below, which then keeps what it could not save for the next time.
  useLayoutEffect(() => {
    unsaved.delete(id);
    return () => {
      isUp.current = false;
    };
  }, []);
  // The list can change in the note while a line is open, so the line is followed by its words.
  const place = line && findMiniTask(task, line.words, line.index);

  /** Words that were not saved go back where they were typed, unless something new stands there by now. */
  const giveBack = (typed: { adding?: string; line?: OpenLine }) => {
    if (isUp.current) {
      setAdding((now) => now || (typed.adding ?? ''));
      setLine((now) => now ?? typed.line ?? null);
    } else {
      unsaved.set(id, { adding: '', line: null, ...unsaved.get(id), ...typed });
    }
  };

  const add = () => {
    if (adding.trim() === '') return;
    setAdding('');
    void session.minis.add(id, [adding]).then((isSaved) => {
      if (!isSaved) giveBack({ adding });
    });
  };

  const saveLine = () => {
    setLine(null);
    if (!line || line.typed === line.words) return;
    // Its mini task is gone from the note, so its words can only become a new one.
    if (place === null) return giveBack({ adding: line.typed });
    void session.minis.rename(id, place, line.typed).then((isSaved) => {
      if (!isSaved) giveBack({ line });
    });
  };

  useOnLeaving(session, () => {
    saveLine();
    add();
  });

  return (
    <BottomSheet title={task.title} name={`Mini tasks of ${task.title}`} onClose={() => session.closeSheet()}>
      <div class="minis">
        {miniTasks.length === 0 ? (
          <p>What are the pieces? Small ones are good.</p>
        ) : (
          <List
            miniTasks={miniTasks}
            open={line && place !== null ? { place, typed: line.typed } : null}
            onTick={(index, done) => void session.minis.tick(id, index, done)}
            onOpen={(index, words) => {
              saveLine();
              setLine({ index, words, typed: words });
            }}
            onType={(typed) => setLine(line && { ...line, typed })}
            onMove={(index, by) => {
              void session.minis.move(id, index, by);
              setLine(line && { ...line, index: index + by });
            }}
            onRemove={(index) => {
              setLine(null);
              void session.minis.remove(id, index);
            }}
            onClose={saveLine}
          />
        )}
        <AddField value={adding} isFirst={miniTasks.length === 0} onType={setAdding} onAdd={add} onFocus={saveLine} />
      </div>
    </BottomSheet>
  );
}

/** At the foot, where it stays while the list scrolls. Enter adds and leaves the keyboard here; each line of a pasted list becomes one. */
function AddField({
  value,
  isFirst,
  onType,
  onAdd,
  onFocus,
}: {
  value: string;
  isFirst: boolean;
  onType: (value: string) => void;
  onAdd: () => void;
  onFocus: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  // With nothing on the list yet there is only one thing to do here.
  useLayoutEffect(() => {
    if (isFirst) field.current?.focus();
  }, []);

  return (
    <form
      class="minis__add"
      onSubmit={(event) => {
        event.preventDefault();
        onAdd();
      }}
    >
      <textarea
        ref={field}
        data-keyboard
        class="focus-input"
        rows={value.split('\n').length}
        value={value}
        aria-label="Add one"
        placeholder="Add one"
        onFocus={onFocus}
        onInput={(event) => onType(event.currentTarget.value)}
        onKeyDown={(event) => {
          // While a word is still being composed, Enter only accepts it.
          if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
          event.preventDefault();
          onAdd();
        }}
      />
      {value.trim() !== '' && (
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
  open: { place: number; typed: string } | null;
  onTick: (index: number, done: boolean) => void;
  onOpen: (index: number, words: string) => void;
  onType: (typed: string) => void;
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => void;
  onClose: () => void;
}

function List({ miniTasks, open, onTick, onOpen, onType, onMove, onRemove, onClose }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const length = useRef(miniTasks.length);
  /** The line that was just closed by the keyboard, which goes back to its words. */
  const closed = useRef<number | null>(null);

  const show = (line: Element | null | undefined) => {
    if (list.current && line instanceof HTMLElement) scrollTo(list.current, line);
  };
  useLayoutEffect(() => show(list.current?.querySelector('[data-done=false]')), []);
  useLayoutEffect(() => show(list.current?.children[open?.place ?? -1]), [open?.place]);
  useLayoutEffect(() => {
    if (miniTasks.length > length.current) show(list.current?.lastElementChild);
    length.current = miniTasks.length;
  }, [miniTasks.length]);

  return (
    <ul class="minis__list" ref={list} aria-label="Mini tasks">
      {miniTasks.map((mini, index) => (
        <li key={index === open?.place ? 'open' : index} class="minis__line" data-done={mini.done}>
          <Tick words={mini.text} done={mini.done} onTick={() => onTick(index, !mini.done)} />
          {index === open?.place ? (
            <OpenLineFields
              typed={open.typed}
              place={index}
              isLast={index === miniTasks.length - 1}
              onType={onType}
              onMove={(by) => onMove(index, by)}
              onRemove={() => onRemove(index)}
              onClose={() => {
                closed.current = index;
                onClose();
              }}
            />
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

function OpenLineFields({
  typed,
  place,
  isLast,
  onType,
  onMove,
  onRemove,
  onClose,
}: {
  typed: string;
  place: number;
  isLast: boolean;
  onType: (typed: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);

  // A line that moves loses the keyboard. It comes back to the key that was pressed, or at the end of the list to the words.
  useLayoutEffect(() => (pressed.current?.isConnected ? pressed.current : field.current)?.focus(), [place]);

  const move = (by: -1 | 1) => (event: { currentTarget: HTMLButtonElement }) => {
    pressed.current = event.currentTarget;
    onMove(by);
  };

  return (
    <form
      class="minis__open"
      onSubmit={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <input
        ref={field}
        class="focus-input"
        type="text"
        value={typed}
        aria-label="Its words"
        autocomplete="off"
        onInput={(event) => onType(event.currentTarget.value)}
      />
      <div class="minis__keys">
        {place > 0 && (
          <button type="button" class="focus-link" onClick={move(-1)}>
            Up
          </button>
        )}
        {!isLast && (
          <button type="button" class="focus-link" onClick={move(1)}>
            Down
          </button>
        )}
        <button type="button" class="focus-link" onClick={onRemove}>
          Take it off the list
        </button>
      </div>
    </form>
  );
}
