# Architecture

## The shape

```
person ─▶ a design (src/ui/calm/*.tsx) ─▶ CalmModel (src/ui/calm/model.ts)
                                              │
                                   FocusSession (src/ui/session.ts)   every action lives here
                                      │                    │
                              rules (src/core)        Store (src/store/store.ts)
                                                       ├─ NoteStore    notes, over Files (src/store/files.ts)
                                                       │                 └─ VaultFiles   an Obsidian vault
                                                       └─ MemoryStore  tests and the preview
```

- **`src/core`** is pure: plain data in, plain data out, the day passed in as an argument. No
  screen, no Obsidian, no clock of its own. Ranking, the run, rewards, the island, first steps,
  reminders and reasons all live here, each with its own test.
- **`FocusSession`** holds what is on screen and is the only thing that changes it. Screens read
  its state and call its methods. It talks to a `Store` and a `Host` (time, notifications,
  opening notes, the assistant), so it runs the same in Obsidian, the preview and tests. What it
  does is split by subject (`cardactions.ts`, `timeractions.ts`, `dayactions.ts`, …) over one shared
  core (`sessioncore.ts`): the state, the one way to change it, and the one way to change a task.
- **`NoteStore`** does all the reading and writing of notes over six small file actions (`Files`), so
  every bit of it is tested with files in memory. Obsidian's part (`src/obsidian/vaultfiles.ts`) only
  carries those six out. Another home for the notes is another `Files`. `UnderWay` counts what is being done
  through them, so that Obsidian can wait for it before it quits; `HalfWritten` makes up for a write that was cut off.
- **"Empty your head"** is `src/ui/heapactions.ts` over the rules in `src/core/heap.ts` and the question in `src/ai/heap.ts`.
  `HeapText` takes the words of each saved task out of the text, and puts them back for Undo, while somebody may go on typing.
- **`RingList`** (`src/ui/ringlist.ts`) keeps up what an iPhone has to ring while Obsidian is closed, one list for all tabs. What
  rings, and when, is the same rule as for the app's pings (`comingUp` in `src/core/pings.ts`); the list and its words are in
  `src/core/rings.ts`. It has files of its own (`src/obsidian/ringing.ts`), so that no note waits for it. `tools/shortcut` writes the
  shortcut that makes reminders of the list.
- **The two shortcuts** are written by `tools/shortcut`: `rings.ts` and `pause.ts` hold the steps of each in order, `files.ts` how
  they read Focus's folder, `words.ts` Apple's names, `shortcut.ts` when they run and what they ask. “Focus pause” reads
  `next.md` and the end of the timer in `timer.md`, and keeps `pause.txt` for itself (`quiet.ts`).
- **The formats of the notes** each have a file in `src/store`: a task (`tasknote.ts`, its body in `taskbody.ts`),
  the plan (`plannote.ts`), the log (`lognote.ts`), and the short ones (`vaultnotes.ts`). `fieldvalues.ts` reads what a
  person may have typed as a value.
- **`src/app`** is the page of an iPhone app over the same rules, session and screens. What the page and the phone say to
  each other is in `phone.ts`: `webphone.ts` is the real phone, `pretendphone.ts` one for tests and the browser. `PhoneApp`
  holds the session, the app's settings and what the phone allows; `ahead.ts` hands over what has to ring and show while the
  app is closed; `news.ts` acts on what the phone tells. `npm run app` builds it, and `preview/phone.html` shows it on a
  pretended phone. The plugin uses none of it.
- **`ios/kit`** is the phone's side of `phone.ts` as a Swift package, all of it that needs neither UIKit nor ActivityKit. `Phone`
  puts it together, and `Calls` answers every call by its name over the bridge. `Notes` works on the files under file coordination,
  `Watch` notices what others change in them, `FolderInUse` knows where they are, and `Pings` holds all that rings. `Thoughts` keeps
  what was said by voice until it is in the tray. What takes the screen, the app gives it (`Screen`). `npm run kit` runs its tests
  on a Mac, without Xcode; one of them reads `phone.ts` and fails when a call is missing on either side.
- **`ios/app`** puts the page on an iPhone, with as little as possible, because nothing in it can be tested without one.
  `AppDelegate` makes the `Phone`, `SceneDelegate` shows the page and says when the app leaves and comes back, `PageScreen` is the
  kit's `Screen`, and `CatchThought` takes a thought by voice. **`ios/widget`** draws what shows outside of the app: what is next,
  a key to catch a thought, and the timer, which iOS counts down by itself. Both of them have **`ios/shared`**: the folder that
  they share, and what the page wears (`Dress`). `ios/project.yml` says what the Xcode project is made from. `npm run ios` makes
  it, puts the page in, and builds the app for the simulator. `npm run phone` signs it, puts it onto an iPhone and opens it there.
- **A design** is one component in `src/ui/calm` and one stylesheet in `src/styles`; the parts of a large one have
  files beside it that begin with its name (`SillShore.tsx`, `sill-shore.css`). It receives
  a `CalmModel` and may arrange things however it likes, but every action it offers is a method
  the session already has. Adding a design means: those two files, its id in `LayoutId`
  (`src/settings.ts`), a case in `src/ui/App.tsx`, an entry in `src/ui/layouts.ts`, and an
  import in `src/styles/index.css`.
- **Look** is a handful of independent choices: design, colours, shape, font, text size, and
  which parts are drawn. A theme is eleven colours, from the list (`src/ui/themes.ts`) or worked out from
  Obsidian's theme or three of the person's own (`src/ui/madethemes.ts`); tests hold all of them to the same
  contrast rules. `src/ui/appearance.ts` turns a look into what the root element wears. Font and size
  are applied by `src/styles/options.css`. A shape is five values (`src/ui/shapes.ts`), and every corner in the
  stylesheets names one of them with the design's own behind it: `border-radius: var(--shape-key, 14px)`. A test
  holds the few that stay as they are. `!important` is allowed in `options.css` and, against Obsidian's own padding
  and for reduced motion, in `base.css`; nowhere else, but for the one line in `app.css` that has to win over the latter.
- **Only `src/main.ts` and `src/obsidian`** import from `obsidian`.

## What is stored where

Plain notes in the vault, in the folder named in settings (default `Focus`): one note per task,
with its fields as properties and its mini tasks as checkboxes in the body
(`src/store/taskbody.ts`), under `tasks/` while open and `archive/` once finished; `plan.md`, the
time set aside for tasks, one line a block;
`appointments.md`; `island.md`; `next.md`, the one thing to do next, rewritten as the card
changes, for Obsidian's Home Screen widget to show (`src/core/next.ts`); `tray.md` for thoughts that are not
tasks yet, added from outside or waiting for the assistant; `timer.md` while a timer
runs (the step it was started on, and its real start and end, so time is reckoned from the clock and survives Obsidian closing);
`rings.json`, what has to ring while Obsidian is closed, which the plugin writes once a person has switched that on, and
`rings-set.json`, the copy that the shortcut “Focus rings” makes of it once it has set the reminders, which Focus only reads;
`pause.txt`, until when the shortcut “Focus pause” is quiet, which Focus never opens;
a log per month under `log/`, with a heading per day; and `Tasks.base`, the table of open tasks,
once a person has asked for it. Settings, including the assistant's key and the answer to the tidy
question, are in the plugin's own data file inside the vault. Three things are not in the vault but on the device: a half
typed thought, the text under "Empty your head" (both `src/ui/draft.ts`), and what is being written into a note, for as long
as that takes (`src/store/halfwritten.ts`). The iPhone app keeps the first two with its own settings, which are in no folder of
notes, and needs no copy of what is being written: the phone puts a note in place in one step.

Two properties of a task are about finishing it, and an older note has neither. `comes-back` says how often it comes
back, in words such as `every 2 weeks` (`src/core/comingback.ts`), and in `Task` it is always worded the same. `last-done`
says when it was finished last, in local time, and is written at every finish.

Two properties of `island.md` are about how long "Keep going" runs (`src/core/keepgoing.ts`), and an older note has neither.
`keep-going` is how long it has come to run, in minutes. `keep-going-in-a-row` is how many in a row ran to their end or, below
zero, were given up. One counts only with the ticket for its reward, which is the saved timer. `takeTimer` hands that to one view
alone, so it counts once, also when two see it end in the same moment. Another device learns of it only by the sync. What the key
says is `session.keepGoingOffer`, because how long Start runs and what the person has set count as well.

## A connected calendar

`src/calendar` turns the text at a private `.ics` address into appointments and all-day lines for a
span of days. It is given its network and its clock, keeps what it read in memory only, and never
puts any of it, or the address, in a note, a log line or an error. Repeating events and time zones
go through `ical.js` (MPL-2.0), with its mistakes worked around in `repeats.ts` and `zones.ts`: some
rules make it loop for ever, so nothing else may call it directly. `read` goes through the whole
text each time, so call it when the days change and not on every draw.

## The two shelves

A task's `done` property says whether it is finished; the folder only follows (`src/core/tidy.ts`). One that comes back
is finished only for that time (`src/core/finishing.ts`): `done` stays empty, `review-on` hides it until then, and its note
stays under `tasks/`.

- **Who reads the archive, and why.** `loadTasks` reads both folders, so `state.tasks` holds
  finished tasks too. "Done today" needs them, and Full's "How it really felt" (it compares the two ratings of
  finished tasks); a new task's name must not repeat an archived one, or the ids would clash;
  "Open the note" on a card finished today must find it; and opening looks for a note whose `done`
  was cleared, to put it back. Ranking, the run and the put-away and waiting lists use open tasks
  only, and pick them by `done`, never by folder. The island reads `island.md` and no task at all.
- **Who moves notes.** Only the session: at finish and when that is taken back, at open for a reopened note, and for
  notes from before the tidy after the person says yes (`tidy`, `tidyLater`, `offerTidy`). The stores
  only carry out one move or one merge at a time and report whether it worked.
- **What cannot be tested here.** That a moved note keeps the links to it, that trash lands in the
  vault's `.trash`, and all of it on an iPhone or through iCloud: that needs a real vault. The
  adapter itself is run in tests over a small stand-in for Obsidian's vault.

## Things that are easy to get wrong

- **Never save a task you loaded earlier.** The person may have changed its note since. Hand
  `changeTask` a function that changes only what the action is about; it is given the task as the note
  says it at that moment. The same goes for blocks (`changeBlocks`) and the island (`changeProgress`).
- A task's note is the person's page. Only the properties and lines an action is about are written
  (`frontmatter.ts`, `taskbody.ts`); everything else stays as typed, to the byte.
- A list on screen can be older than its note, so a mini task is found by its words and not by its place alone.
- A task's id is the name of its note and changes with it. What a screen holds about a task goes by `session.keyOf(id)`,
  which stays the same.
- What a sheet saves on leaving (`useOnLeaving`) it may save twice: when the session is left (`session.leave()`, as the
  page is hidden or Obsidian quits), and when the sheet goes.
- What is saved while it is typed (`src/ui/saving.ts`) changes the state without telling the screens (`setUntold`).
  `state.tasks` has it at once, the card in `state.run` only when the sheet is left. What has to ring follows at once, too.
- `task.minutes` is null when nobody has said. Rules use `workMinutes(task)`; screens never show it.
- `done` alone does not say whether a task was finished today: one that comes back never has it. Ask `isFinishedSince`
  or `isDoneOn` (`src/core/rank.ts`).
- A card that was dealt with stays in `state.run`, while its task may be away until it comes back, or open again with a
  second card. The open tasks that are on no card are `awayFromRun` (`src/ui/returning.ts`).
- A card's `seconds` is null unless it asks for less than usual. How long Start runs on it is `session.startSeconds(card)`, which
  is asked for each time and kept nowhere, so that a change in the settings or in the task's `timer` counts at once.

- Styles must stay nested under `.focus`. Obsidian styles every `button` and `input`; the reset in
  `base.css` is deliberately weak (`:where`) so component classes can restyle. A rule for the background or the shadow of a
  field needs three classes, or Obsidian's own win while the field is pointed at, pressed or typed in.
- A field that grows is as tall as a copy of its words that lies behind it (`GrowingField.tsx`, `growing.css`), because not
  every Safari can size a field by what is in it. What changes how the words run has to change both, as `.focus-input` does.
- Sheets sit beside the scroller, not inside it, so they stay put while the page scrolls.
- In a docked pane Obsidian's status bar lies over the foot, and on a phone its floating bar. The tab says how much that covers
  (`onResize` in `view.ts`), and the page and the sheets keep `--foot-room` free for it (`undo.css`). Look at
  `?bar=27`: what fitted before still has to fit.
- A key may go away with its own press: `src/ui/keyboard.ts` watches every drawing and finds the keyboard another place.
- An iPhone shows its keyboard only for a field that is focused right at a touch. One that is focused after an `await`, a timer or
  an address has the caret and no keyboard, so the app's page asks the phone for it (`phone.keyboard`).
- The app's page is see-through until there is a planner or "Opening…" to show, because the rings of the launch screen go on
  standing behind it (`PageScreen.swift`). Whatever else is shown before that needs a ground of its own.
- The app's page ends where the keyboard begins, so it is half as high while something is typed. What has to be found then has to be
  found in that half.
- When something else comes to lie under the finger, `src/ui/doubletap.ts` holds the second half of a double tap. It cannot
  know of a key that stays where it is and means something else: that one waits by `useSettled`, as the large key does.
- A tab can be in a window of its own, and be moved there while it is open. So nothing in `src/ui` uses the global
  `document`: it uses the `page` that `App` is handed, or the `ownerDocument` of its own element.
- Imports use explicit `.ts` and `.tsx` extensions and `import type`, because the tests run by
  type stripping. The screens can be tested too: `tests/ui/drawn.ts` draws them on a page that is only pretended.
- A component that subscribes to the session must read its state once after subscribing; the
  session can change between first render and the effect.
- The preview with sample data hides empty-state problems. Test from `?empty=1`.
- Text size is CSS `zoom` on the root, so the largest text in a docked sidebar leaves a design 215 px
  (`src/styles/narrow.css`). Look at `?size=1.3` in a 280 px pane. Safari counts the zoom twice in `cqi` and `cqb`.
