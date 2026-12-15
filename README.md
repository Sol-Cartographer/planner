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

## What it does

- **Calm mode:** one card, a Start key (5 minutes by default), "I'm stuck",
  "Another" and "Capture". Three layouts to choose from: Instrument, Lantern, Cove.
- **Full mode:** today's run, appointments, start-by dates, how dreaded tasks
  really felt, the island and the tray.
- **Look:** sixteen colour themes and the three layouts, switchable at any time.
- **Assistant (optional):** Claude, OpenAI, Gemini or a local model, with your
  own key. It sorts the tray into tasks and makes a step smaller. Everything
  else works without it.
- **Reminders:** only while Obsidian is open. Ten minutes before and at each
  appointment, at the hard stop, and when a timer ends.

## Where your data lives

Plain notes in the vault, in the folder named in settings (default `Focus`):

| Note | Holds |
|---|---|
| `tasks/<title>.md` | one task; its fields are the note's properties |
| `tray.md` | captured thoughts, one bullet each |
| `appointments.md` | `- 2026-12-15 09:30 Team call`, one per line |
| `island.md` | timber, stone and today's energy |
| `log/<day>.md` | what happened, including how long each start took |

## Working on it

```
npm install
npm test            # the rules, the note formats, the assistant layer, the screen flow
npm run check       # type-check
npm run preview     # builds the browser preview into build/preview
npm run build       # builds the plugin into build/plugin
tools/install.sh "<path to the vault>"
```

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
