import { useState } from 'preact/hooks';

import { HEADS_UP_MINUTES } from '../core/alerts.ts';
import { spanText } from '../core/anchor.ts';
import { cleanTimer } from '../core/tasks.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import { Choices, Group } from '../ui/choices.tsx';
import { TimeField } from '../ui/dayparts.tsx';
import { KEEP_GOING_LENGTHS, START_LENGTHS } from '../ui/editing.ts';
import { Section, Toggle } from '../ui/lookcontrols.tsx';
import { MinutesChoice } from '../ui/MinutesChoice.tsx';
import { BottomSheet } from '../ui/parts.tsx';
import { CopySection } from './CopySection.tsx';
import type { Allowed } from './phone.ts';
import type { PhoneApp } from './phoneapp.ts';
import { SheetKey } from './SheetKey.tsx';

const TO_PHONE_SETTINGS = 'Open the phone’s settings';

const SAID_OF_PINGS: Record<Allowed, string> = {
  notAsked: 'They are off until you allow them.',
  yes: 'They are on. Your phone’s settings can change that, and how they sound.',
  no: 'They are off. Your phone’s settings can turn them on.',
};

/** The app's own page of settings. Whatever is changed here is saved at once. */
export function AppSettings({ app }: { app: PhoneApp }) {
  // It stays so when the notes are found while the sheet is open, or a part would fold away under the finger.
  const [isAboutNotes] = useState(app.isOutOfReach);
  return (
    <BottomSheet title="Settings" name="Settings of Focus" onClose={() => app.session.closeSheet()}>
      <div>
        <PingsSection app={app} open={!isAboutNotes} />
        <TimerSection app={app} />
        <DaySection app={app} />
        <CalendarSection app={app} />
        <NotesSection app={app} open={isAboutNotes} />
        <CopySection app={app} />
        <PrivacySection />
      </div>
    </BottomSheet>
  );
}

function PingsSection({ app, open }: { app: PhoneApp; open: boolean }) {
  const { pings } = app.phoneSays;
  return (
    <Section title="Pings" chosen={pings === 'yes' ? 'On' : 'Off'} open={open}>
      <p class="focus-small">
        Your phone can ring when a timer ends, when it is time for something you planned, {HEADS_UP_MINUTES} minutes before your own
        appointments and at their time, for a word a day, and at your hard stop, the end of your day. It does so while Focus is
        closed, too.
      </p>
      <p class="focus-small" role="status">
        {SAID_OF_PINGS[pings]}
      </p>
      <p class="focus-small">On a locked phone a ping shows the name of its task, too, unless your phone hides previews.</p>
      {pings === 'notAsked' ? (
        <button type="button" class="focus-key" onClick={() => void app.allowPings()}>
          Allow pings
        </button>
      ) : (
        <button type="button" class="focus-key" onClick={() => openPhoneSettings(app)}>
          {TO_PHONE_SETTINGS}
        </button>
      )}
      {pings === 'yes' && <DailyWord app={app} />}
    </Section>
  );
}

function DailyWord({ app }: { app: PhoneApp }) {
  const { dailyWord, dailyWordAt } = app.settings;
  return (
    <>
      <Toggle
        label="A word a day"
        note="One small step, on days when nothing else rings. After three days it keeps quiet until you look in."
        on={dailyWord}
        onChange={(on) => app.changeSettings({ dailyWord: on })}
      />
      {dailyWord && <TimeField id="focus-daily-word" label="It comes at" time={dailyWordAt} onChange={(time) => app.setTime('dailyWordAt', time)} />}
    </>
  );
}

function TimerSection({ app }: { app: PhoneApp }) {
  const { startMinutes, keepGoingMinutes } = app.settings;
  const setStart = (minutes: number | null) => app.changeSettings({ startMinutes: minutes ?? DEFAULT_SETTINGS.startMinutes });
  const setKeepGoing = (minutes: number | null) => app.changeSettings({ keepGoingMinutes: minutes });
  return (
    <Section title="Timer" chosen={spanText(startMinutes)}>
      <Group label="Start runs for">
        <MinutesChoice options={START_LENGTHS} chosen={startMinutes} clean={cleanTimer} onChoose={setStart} onType={setStart} />
      </Group>
      <p class="focus-small">The pencil on a card gives a single task a length of its own.</p>
      <Group label="Keep going runs for">
        <Choices options={[null]} chosen={keepGoingMinutes} name={() => 'Grows with you'} onChoose={setKeepGoing} />
        <MinutesChoice options={KEEP_GOING_LENGTHS} chosen={keepGoingMinutes} clean={cleanTimer} onChoose={setKeepGoing} onType={setKeepGoing} />
      </Group>
      <p class="focus-small">
        Begins short and grows with you: a little more when that goes well, a little less when it was too long.
      </p>
    </Section>
  );
}

function DaySection({ app }: { app: PhoneApp }) {
  const { dayStart, hardStop } = app.settings;
  const [isRefused, setRefused] = useState(false);
  const change = (which: 'dayStart' | 'hardStop') => (time: string) => setRefused(!app.setTime(which, time));
  return (
    <Section title="Your day" chosen={`${dayStart} to ${hardStop}`}>
      <p class="focus-small">
        Focus plans nothing outside these two times. The second is your hard stop: after it, nothing more is asked of the day.
      </p>
      <TimeField id="focus-day-from" label="From" time={dayStart} onChange={change('dayStart')} />
      <TimeField id="focus-day-until" label="Until" time={hardStop} onChange={change('hardStop')} />
      <p role="status">{isRefused && 'Until has to be later than From, on the same day. Your times are as they were.'}</p>
    </Section>
  );
}

function CalendarSection({ app }: { app: PhoneApp }) {
  const { showsCalendar } = app.settings;
  const { calendar } = app.phoneSays;
  const isRefused = calendar === 'no';
  return (
    <Section title="My calendar" chosen={showsCalendar ? 'Shown' : 'Off'} open={isRefused}>
      <Toggle
        label="Show it on the Day screen"
        note="What is in it stands beside your plan."
        on={showsCalendar}
        onChange={(on) => void app.showCalendar(on)}
      />
      <p class="focus-small" role="status">
        {isRefused ? 'Your phone does not let Focus read it. Your phone’s settings can change that.' : 'Focus only reads it, and keeps nothing of it.'}
      </p>
      {showsCalendar && calendar === 'yes' && <SheetKey words="Choose calendars" open={() => app.chooseCalendars()} />}
      {isRefused && (
        <button type="button" class="focus-key" onClick={() => openPhoneSettings(app)}>
          {TO_PHONE_SETTINGS}
        </button>
      )}
    </Section>
  );
}

function NotesSection({ app, open }: { app: PhoneApp; open: boolean }) {
  const { session } = app;
  const { kind, name } = app.phoneSays.home;
  const isPicked = kind === 'picked';
  return (
    <Section title="Your notes" chosen={isPicked ? name : 'On this phone'} open={open}>
      <p class="focus-small">
        Your tasks are small files, and they are yours.{' '}
        {isPicked
          ? `They are in “${name}”, the folder you chose.`
          : 'You find them in the Files app, under On My iPhone, in the folder Focus. What you let go is in the folder Trash there.'}
      </p>
      {app.isOutOfReach && <p>They cannot be reached just now, and Focus goes on trying. If their folder was moved, choose it once more.</p>}
      {session.isBusy ? (
        <p>The folder stays as it is while a timer runs or its win is on screen. After that you can change it.</p>
      ) : (
        <>
          <p class="focus-small">
            Choose another folder only if your tasks already live somewhere else, such as the Focus folder of an Obsidian vault. Nothing is moved.
            What is here now is back when you return.
          </p>
          <SheetKey words="Choose another folder" open={() => app.changeFolder('folder.pick')} />
          {isPicked && (
            <button type="button" class="focus-key" onClick={() => void app.changeFolder('folder.useOwn')}>
              Back to the app’s own folder
            </button>
          )}
        </>
      )}
    </Section>
  );
}

function PrivacySection() {
  return (
    <Section title="Privacy" chosen="">
      <p class="focus-small">
        There is no account and no server, and Focus sends nothing anywhere. Your notes leave this phone only through you: when you choose a
        folder that is in iCloud, back up the phone, or send a copy to someone.
      </p>
    </Section>
  );
}

/** Only there can the person take back what they told the phone. */
function openPhoneSettings({ phone }: PhoneApp): void {
  void phone.ask('phone.openSettings');
}
