import { useLayoutEffect, useRef, useState } from 'preact/hooks';

import { findMiniTask, wordsTyped } from '../core/minitasks.ts';
import type { MiniTask, Task } from '../core/types.ts';
import { useOnLeaving } from './leaving.ts';
import { OpenMini } from './OpenMini.tsx';
import { BottomSheet } from './parts.tsx';
import type { FocusSession } from './session.ts';
import { Tick } from './Tick.tsx';

/** A line that is open to be changed. */
interface OpenLine {
  /** Tells it from any that was open before, which can have had the same words. */
  number: number;
  /** Where it stood. */
  index: number;
  /** The words it had when it was opened. */
  opened: string;
  /** The words it can have in the list by now: those that were saved last, and any that could not be saved since. */
  words: readonly string[];
  /** What is in its field. */
  typed: string;
}

/** What could not be saved when the sheet closed, by task. The next time it is open it is there again. */
const unsaved = new Map<string, { adding: string; line: OpenLine | null }>();

/** Where an open line is by now. The list can change in the note meanwhile, so it is followed by its words. */
function placeOf(task: Task, { index, words }: OpenLine): number | null {
  return words.flatMap((each) => findMiniTask(task, each, index) ?? [])[0] ?? null;
}

/** The mini tasks of a task: ticked, added, reworded, put in another order and taken off. */
export function MinisSheet({ task: drawn, session }: { task: Task; session: FocusSession }) {
  // Asked for here, because the screens are not told of what is saved while it is typed.
  const task = session.subject ?? drawn;
  const { id, miniTasks } = task;
  const [adding, setAdding] = useState(unsaved.get(id)?.adding ?? '');
  const [line, setLine] = useState(unsaved.get(id)?.line ?? null);
  const openings = useRef(line?.number ?? 0);
  const isUp = useRef(true);
  // Stands before the last saving below, which then keeps what it could not save for the next time.
  useLayoutEffect(() => {
    unsaved.delete(id);
    return () => {
      isUp.current = false;
    };
  }, []);
  const place = line && placeOf(task, line);
  // When its mini task is gone from the note, its words can only become a new one, and only when they were never saved.
  useLayoutEffect(() => {
    if (!line || place !== null) return;
    setLine(null);
    if (wordsTyped(line.typed, line.opened) !== line.words.at(-1)) setAdding((now) => now || line.typed);
  }, [line, place]);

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
  useOnLeaving(session, add);

  /** Saves the words of the open line, which from then on is looked for by the new ones too. */
  const saveWords = async (line: OpenLine, from: string, to: string, isTyping: boolean): Promise<boolean> => {
    const lookFor = (words: string[]) => setLine((now) => (now?.number === line.number ? { ...now, words } : now));
    const words = [to, ...line.words];
    lookFor(words);
    const isSaved = await session.minis.rename(id, placeOf(task, line) ?? line.index, from, to, isTyping);
    if (isSaved) lookFor([to]);
    else if (!isTyping) giveBack({ line: { ...line, opened: from, words } });
    return isSaved;
  };

  return (
    <BottomSheet title={task.title} name={`Mini tasks of ${task.title}`} onClose={() => session.closeSheet()}>
      <div class="minis">
        {miniTasks.length === 0 ? (
          <p>What are the pieces? Small ones are good.</p>
        ) : (
          <List
            miniTasks={miniTasks}
            open={line && place !== null ? { line, place } : null}
            session={session}
            onTick={(index, done) => void session.minis.tick(id, index, done)}
            onOpen={(index, words) => setLine({ number: (openings.current += 1), index, opened: words, words: [words], typed: words })}
            onType={(typed) => setLine(line && { ...line, typed })}
            onSave={saveWords}
            onMove={(index, by) => {
              void session.minis.move(id, index, by);
              setLine(line && { ...line, index: index + by });
            }}
            onRemove={(index) => {
              setLine(null);
              return session.minis.remove(id, index);
            }}
            onClose={() => setLine(null)}
          />
        )}
        <AddField value={adding} isFirst={miniTasks.length === 0} onType={setAdding} onAdd={add} onFocus={() => setLine(null)} />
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
  open: { line: OpenLine; place: number } | null;
  session: FocusSession;
  onTick: (index: number, done: boolean) => void;
  onOpen: (index: number, words: string) => void;
  onType: (typed: string) => void;
  onSave: (line: OpenLine, from: string, to: string, isTyping: boolean) => Promise<boolean>;
  onMove: (index: number, by: -1 | 1) => void;
  onRemove: (index: number) => Promise<void>;
  onClose: () => void;
}

function List({ miniTasks, open, session, onTick, onOpen, onType, onSave, onMove, onRemove, onClose }: ListProps) {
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
            <OpenMini
              key={open.line.number}
              session={session}
              opened={open.line.opened}
              typed={open.line.typed}
              place={index}
              isLast={index === miniTasks.length - 1}
              onType={onType}
              onSave={(...change) => onSave(open.line, ...change)}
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
