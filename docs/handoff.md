# Handoff

Updated 15 December 2026, by the third architect chat. The next architect chat starts here.
Keep this file current and short; replace it, do not append to it.

## Where things stand

- Released: 0.1.0 to 0.5.0 on GitHub (`main`). 789 tests pass.
- 0.4.0 is the vault tidy (`docs/roadmap.md` item 2) and a fix from the owner's first real use:
  Look is now at the top of every design and is a command. See `CHANGELOG.md`.
- 0.5.0 adds `next.md`, a note that names the card in hand, for Obsidian's own "View a note"
  Home Screen widget (`src/core/next.ts`; the session keeps it up at the end of `set()`).
- The owner has seen Focus on their iPhone and is new to Obsidian. Which version they run is
  not known here; assume neither 0.4.0 nor 0.5.0 has been installed by anyone.
- Next is roadmap item 3: a week of real use, and fixing what it turns up. What the owner
  reports comes before anything else.
- The assistant has never made a live call.

## What the owner ruled last (18 to 21 Dec 2026)

- **The repo is public** since 21 Dec 2026, by the owner's word, so a friend of theirs can
  install with BRAT by pasting the repo's address. Its history was scanned first for names,
  paths and keys and held none. After the change the page and the latest release's three files
  were fetched without sign-in. Nobody has yet installed through BRAT.
- A guide for that friend (install on iPhone, first use, the keys, the widget) was written as a
  Claude doc outside the repo, "Focus: getting started". Its labels for creating a vault on
  iPhone, BRAT's version picker and adding the widget are unconfirmed.
- The owner asked what the iPhone can be given: a widget, reminders with Obsidian closed, and
  whether that needs an app of their own. The brief is `council/brief-ios.md`; Astra ran out of
  allowance before replying, so `council/gpt-ios.md` holds its three leads and what the
  architect confirmed from Obsidian's, BRAT's and GitHub's own pages. The owner said yes to a
  small "what is next" note for Obsidian's View Note widget; that is 0.5.0.
- The owner asked whether a finance tracker belongs in Obsidian. Not part of Focus; no ruling.

## How the tidy works, in one breath

A task's `done` property says whether it is finished; its note sits under `tasks/` while open and
`archive/` once finished, and everything reads both. The session moves a note at finish, moves a
reopened one back at open, and for notes from before 0.4.0 asks once (`tidyOffer`, `tidy`,
`tidyLater`, `offerTidy` in `src/ui/session.ts`; rules in `src/core/tidy.ts`; the month log in
`src/store/lognote.ts`). The rulings are in `docs/decisions.md`; who reads the archive is in
`docs/architecture.md`.

## Checked, and how

- **In real Obsidian on the Mac, 0.3.0 only** (by the previous architect, driving the owner's
  vault): the plugin loads; Start and the ticking seconds; closing the tab and reopening by
  `obsidian://focus` resumes the timer at the true time left, so the address and `timer.md` work;
  "I did it" and the win screen; Keep going and its reward; the day's log; and Obsidian's phone
  layout (`app.emulateMobile(true)`) opens by the address and fits.
- **0.4.0, in tests:** every tidy rule (`tests/core/tidy.test.ts`, `tests/core/logline.test.ts`,
  `tests/store/lognote.test.ts`, `tests/store/memory.test.ts`, `tests/ui/session.test.ts`).
- **0.4.0, in the browser preview only** (`?tidy=1` gives a vault from before the tidy): the
  question above all six designs and Full at 375 and 1280 wide, in all 25 themes by script (in
  the pane, nothing covered, no sideways scroll, contrast at least 4.63); "Not now", "Yes, tidy"
  and the "Tidied" line; no question from `?empty=1` or the plain sample; a Look control inside
  the first screen of every design at a pane 480 high, at 280, 375 and 1280 wide, empty, with
  sample data and with a timer running, opening the sheet when pressed.

## Never run for real

- **All of `src/store/vault.ts`.** No test imports it. New in 0.4.0 and so untried anywhere:
  `taskPath` (54–57), `createTask`'s taken names (70, 73), `saveTask` finding a note on either
  shelf (79, 82), `loadShelves` (91–98), `moveTask` (100–111), `appendLog` into the month note
  (178–180), `loadDailyLogs` (182–184), `mergeDailyLog` (186–201) and the helpers under them
  (214–275). Three things there need a real vault: that `fileManager.renameFile` keeps links to a
  moved note, that `vault.trash(file, false)` lands in the vault's `.trash`, and that
  `file.parent?.path` picks out the notes directly inside a folder.
- **`VaultStore.saveNext`** (0.5.0; line numbers above are 0.4.0's and have shifted by its
  seven lines). Nobody has seen `next.md` in Obsidian's widget: how it draws the note, how soon
  it refreshes, whether the `obsidian://focus` line can be tapped from the opened note, and how
  the README's steps for adding the widget match iOS 27.
- **The 0.4.0 lines in `src/main.ts`, `src/obsidian/host.ts`, `src/obsidian/view.ts`:** the
  commands "Tidy the Focus folder" and "Look", the notice, the version from the manifest, and
  the tidy answer saved to the plugin's data file.
- The two Obsidian settings the README describes (Excluded files, the graph filter
  `-path:Focus`) were written from Obsidian's help pages; the filter's syntax was not confirmed.
- From 0.3.0: the actual iPhone, the Shortcut hand-off and its return, the Timer field on the
  settings page, `capture=` on the address, and "Did you get to it?" in Obsidian.
- Not checked anywhere: a docked sidebar, notifications, "Send this line to Focus", a real touch
  screen, keyboard-only use, a screen reader, the timer reaching zero by itself, the "Sort the
  tray" state, shapes arch, pebble and square, and the tidy's failure message on screen.

## To install into the owner's vault

The vault is in iCloud, which macOS blocks for the Claude app, so the owner runs
`tools/install.sh "<vault path>"` in their own terminal. Obsidian goes on running the old copy
until Focus is turned off and on under Settings, Community plugins, or the vault's window is
reopened. iCloud carries the plugin folder to the iPhone; there it is turned on in the same place.
The first open of 0.4.0 will show the tidy question, since the vault has finished tasks under
`tasks/` and daily logs. A guide with screenshots was left for the owner outside the repo.

## How the advisors are called

Neon: `agy -p "<brief>" --model gemini-pro-orchestrator-neon`, from a folder with no spaces in its
path. Astra, only when the owner names it: the `codex` program inside the ChatGPT app,
`codex --search exec -m gpt-6.3-astra -s read-only --skip-git-repo-check -o <file> "<brief>" < /dev/null`.
Briefs and replies are in `council/` (briefs 6 and 7 are the review and the timer). None was
asked for 0.4.0.

## Known rough edges

- `next.md` is written only while Focus is open, so the widget shows what Focus last knew. Two
  devices both write it. A title that begins with `#`, `-` or `>` is drawn by the widget as a
  heading, list or quote. A write that fails is not tried again until the card changes.
- "Not now" to the tidy question is asked again once in every new version, and versions are
  coming every few days.

- A device still on 0.3.0 reads only `tasks/`: it does not see archived tasks, so "How it really
  felt" is short there and a new task can take an archived one's name. Focus then treats the note
  under `tasks/` as the task and moves neither. Update both devices together.
- The whole archive is read at every open, as finished tasks always were. It grows without end.
- A finished note the person filed in a subfolder of `tasks/` is read but never moved.
- In the four designs with Look under the name, the touch area reaches up over "FOCUS", so
  pressing the name opens Look too.
- While the tidy question shows it adds 140 to 180px above the design.
- After "More to do" on the only card, a reload shows that card waiting again.
- Each open view keeps its own copy of the island and writes it whole, so two devices that both
  pay a reward before syncing can overwrite one another's timber.
- "Reload from notes", or midnight passing, while the win screen is up drops back to the card.
- If `timer.md` cannot be written, that start's reward is not paid (the note is the claim).
- Folio, Sill and Brace have no Calm / Full switch; Sill and Brace have no energy control.
- In Sill a card kept with "More to do" cannot be reopened the same day.
- Full's two-column sets are balanced by the browser, so a module can change column as lists grow.
- The time-until line refreshes only when the screen redraws.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
