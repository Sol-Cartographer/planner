# Focus

A calm planner that runs inside Obsidian, built for ADHD and for the tasks you
keep avoiding: one card at a time, a tiny first step, and an island that only
grows. This is an early test version.

## Install

Focus is not in Obsidian's plugin list yet, so it is installed with BRAT, a
plugin for trying plugins early. It works the same on Mac and iPhone.

1. In Obsidian, open Settings, then Community plugins. Turn community plugins
   on if they are off, choose Browse, and install and enable **BRAT**.
2. Open BRAT's settings, choose **Add beta plugin**, and paste
   `https://github.com/Sol-Cartographer/planner`.
3. Back in Community plugins, turn on **Focus**. Open it from the target icon
   in the ribbon, or with the command "Focus: Open".

To install by hand instead, download `main.js`, `manifest.json` and
`styles.css` from the latest release into `<your vault>/.obsidian/plugins/focus/`.

On an iPhone the steps are the same, in the Obsidian app. If your vault syncs
through iCloud and Focus is already installed on your Mac, it is already on the
phone: open the vault there, go to Settings, Community plugins, and turn it on.

## On an iPhone

- **One tap to open.** Focus answers to the address `obsidian://focus`. In the Shortcuts app,
  make a shortcut with the single action "Open URLs" set to that address and add it to the Home
  Screen. `obsidian://focus?capture=Call%20the%20bank` opens Focus and adds the thought.
- **Your next card on the Home Screen.** Focus keeps a small note, `next.md` in its folder, that
  names the card in hand and its first step. Obsidian's own widget can show it: touch and hold
  the Home Screen, tap Edit, then Add Widget, choose Obsidian and "View a note", then touch and
  hold the new widget, choose Edit Widget and pick your vault and the note `next`. Tapping the
  widget opens the note; its last line, "Open Focus", opens the planner. The widget shows what
  Focus last wrote, so it changes when Focus has been open. Obsidian's widgets need iOS 18 or
  later and are not offered while "Require Face ID" is on in Obsidian's settings.
- **A timer that rings.** iOS pauses Obsidian when you leave it, so Focus cannot ring by itself.
  Make a shortcut, named for example `Focus bell`, that receives text and runs "Start Timer" for
  that many seconds. Put its name in Focus's settings under Timer. Start then hands it the
  timer's length and comes straight back; the phone's own Clock rings at the end.
- **Coming back.** The running timer is kept in the vault with its real start and end, so
  reopening Obsidian shows the true time left. If it ended while you were away, Focus asks once,
  "Did you get to it?", and takes your word.

## What it does

- **Calm mode:** one card, a Start key (5 minutes by default), "I'm stuck",
  "Another" and "Capture". "Already done" and "Not today" (back tomorrow, with
  Undo) leave a card without a timer, and the pencil edits it in place. Three
  layouts to choose from: Instrument, Lantern, Cove.
- **Capture:** every thought becomes a task at once. It joins today's run if
  there is room and is put away otherwise; the card on screen never moves.
- **Full mode:** today's run, appointments (with a form to add one), start-by
  dates, how dreaded tasks really felt, the island, and everything put away.
- **Look:** four separate choices, switchable at any time: six designs (Instrument,
  Lantern, Cove, Folio, Sill, Brace), twenty-five colour themes, nine button
  shapes and nine fonts. A theme brings its own font, which you can override.
  "Look" is at the top of every design, and the command "Focus: Look" opens it from anywhere.
- **Assistant (optional):** Claude, OpenAI, Gemini or a local model, with your
  own key. It gives a new task its first step, estimate and any date it
  mentions, and makes a step smaller when you are stuck. Without it, the first
  step is chosen by simple rules from the task's opening verb.
- **Reminders:** only while Obsidian is open. Ten minutes before and at each
  appointment, at the hard stop, and when a timer ends.

## Working with your notes

- **Send this line to Focus** (a command, so it can have a hotkey): put the
  cursor on a line of any note, or select some text, and run it. The line
  becomes a task, your note is left as it was, and the card shows "From" with
  the note's name, which opens it.
- **Catch a thought** (a command): a one-line box from anywhere in Obsidian.
- Each task is itself a note. The title on a card opens it; anything you write
  in its body shows on the card as where you left off.
- A line added to `tray.md` from outside, for example by an Apple Shortcut, is
  turned into a task the next time Focus opens.

## Where your data lives

Plain notes in the vault, in the folder named in settings (default `Focus`):

| Note | Holds |
|---|---|
| `tasks/<title>.md` | one open task; its fields are the note's properties |
| `archive/<title>.md` | the same note once the task is finished, moved whole |
| `tray.md` | thoughts added from outside Focus, one bullet each, until it next opens |
| `appointments.md` | `- 2026-12-15 09:30 Team call`, one per line |
| `island.md` | timber, stone and today's energy |
| `next.md` | what is next, in two lines, kept up to date for a Home Screen widget |
| `timer.md` | the timer that is running, with its real start and end; removed when it ends |
| `log/<month>.md` | what happened, a heading per day, in plain words with no links |

## Keeping your graph and search your own

Focus keeps its notes in one folder and tidies after itself: a finished task's note moves from
`tasks/` to `archive/`, and the log is one note per month. To leave a finished task open, clear
its `done` property; the note goes back to `tasks/` the next time Focus opens.

If you used an earlier version, Focus asks once before moving what is already there, and says
how many notes. Nothing is deleted: finished notes are moved, and each old daily log is copied
into its month before the emptied note goes to the vault's `.trash` folder. "Not now" leaves
everything as it is; the command "Focus: Tidy the Focus folder" asks again whenever you like.

Focus never changes Obsidian's own settings. Two of them, set by you, keep its notes out of
your way (replace `Focus` with your folder's name if you changed it):

- **Search and suggestions.** Settings, Files and links, Excluded files (under Advanced), Manage:
  add `Focus/archive` and `Focus/log`. Obsidian then hides those notes in search, the graph and
  unlinked mentions, and makes them less noticeable in the quick switcher and link suggestions.
  They stay in the vault and Focus still reads them.
- **Graph.** Open the graph, then Filters, and put `-path:Focus` in its search box. The graph
  then shows your notes without any of the planner's, open tasks included.

## Working on it

```
npm install
npm test            # the rules, the note formats, the assistant layer, the screen flow
npm run check       # type-check
npm run preview     # builds the browser preview into build/preview
npm run build       # builds the plugin into build/plugin
tools/install.sh "<path to the vault>"
```

After `tools/install.sh`, Obsidian goes on running the copy it already loaded. Turn Focus off
and on again under Settings, Community plugins, or reopen the vault's window, to run the new one.

## How the code is laid out

| Folder | What is in it |
|---|---|
| `src/core` | the rules, as pure functions: ranking, the run, rewards, the island, reminders |
| `src/store` | where data is kept: the `Store` interface, the vault, and an in-memory one for tests |
| `src/ai` | the assistant: one small interface and a provider for each service |
| `src/ui` | the screens (Preact), the session that drives them, and the themes |
| `src/styles` | the styles: shared materials first, then one file per layout |
| `src/obsidian`, `src/main.ts` | the only code that knows about Obsidian |
| `preview` | the same screens in a browser on sample data |
| `tests` | one test file per source file |

## Not built yet

Sharing with another person, notifications while Obsidian is closed, and
reading a real calendar.
