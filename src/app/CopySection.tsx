import type { JSX } from 'preact';
import { useState } from 'preact/hooks';

import { shortDate } from '../core/dates.ts';
import { backupIn } from '../store/backup.ts';
import type { Backup } from '../store/backup.ts';
import { Section } from '../ui/lookcontrols.tsx';
import { bringBackCopy, shareCopy } from './copies.ts';
import type { PhoneApp } from './phoneapp.ts';
import { SheetKey } from './SheetKey.tsx';

const WHAT_IT_IS = 'One file with all your notes, to keep somewhere safe or to take to another phone. Your settings are not in it.';

/** Saves all the notes in one file, and brings such a file back once the person has read what that does. */
export function CopySection({ app }: { app: PhoneApp }) {
  const [said, setSaid] = useState('');
  const [picked, setPicked] = useState<Backup | null>(null);
  const say = (words: string, copy: Backup | null = null) => {
    setSaid(words);
    setPicked(copy);
  };

  const share = async () => {
    say('');
    say(await shareCopy(app));
  };

  const pick = async () => {
    say('');
    const text = await app.phone.ask('copy.pick');
    if (text === null) return;
    const copy = backupIn(text);
    if (!copy) return say('That file is not a copy of Focus, so nothing was changed.');
    say(`Your notes here go to the trash, and those in the copy of ${shortDate(copy.made)} take their place. You can undo it.`, copy);
  };

  const bringBack = (copy: Backup) => {
    say('');
    bringBackCopy(app, copy).catch(() => say('That could not be finished just now. Bring the copy back once more.'));
  };

  const unlessBusy = (key: JSX.Element) => (app.session.isBusy ? <p>One can be brought back once the timer or its win is done.</p> : key);

  return (
    <Section title="A copy" chosen="">
      <p class={said === '' ? 'focus-small' : undefined} role="status">
        {said || WHAT_IT_IS}
      </p>
      {picked ? (
        <>
          {unlessBusy(
            <button type="button" class="focus-key" onClick={() => bringBack(picked)}>
              Bring it back
            </button>,
          )}
          <button type="button" class="focus-key" onClick={() => say('')}>
            Leave it
          </button>
        </>
      ) : (
        <>
          <SheetKey words="Save a copy" open={share} />
          {unlessBusy(<SheetKey words="Bring one back" open={pick} />)}
        </>
      )}
    </Section>
  );
}
