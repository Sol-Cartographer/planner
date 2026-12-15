# Architecture

## The shape

```
person ─▶ a design (src/ui/calm/*.tsx) ─▶ CalmModel (src/ui/calm/model.ts)
                                              │
                                   FocusSession (src/ui/session.ts)   every action lives here
                                      │                    │
                              rules (src/core)        Store (src/store/store.ts)
                                                       ├─ VaultStore   notes in an Obsidian vault
                                                       └─ MemoryStore  tests and the preview
```

- **`src/core`** is pure: plain data in, plain data out, the day passed in as an argument. No
  screen, no Obsidian, no clock of its own. Ranking, the run, rewards, the island, first steps,
  reminders and reasons all live here, each with its own test.
- **`FocusSession`** holds what is on screen and is the only thing that changes it. Screens read
  its state and call its methods. It talks to a `Store` and a `Host` (time, notifications,
  opening notes, the assistant), so it runs the same in Obsidian, the preview and tests.
- **A design** is one component in `src/ui/calm` and one stylesheet in `src/styles`. It receives
  a `CalmModel` and may arrange things however it likes, but every action it offers is a method
  the session already has. Adding a design means: those two files, its id in `LayoutId`
  (`src/settings.ts`), a case in `src/ui/App.tsx`, an entry in `src/ui/LookSheet.tsx`, and an
  import in `src/styles/index.css`.
- **Look** is four independent choices: design, colour theme, button shape, font. A theme is
  eleven colours (`src/ui/themes.ts`) and a test holds every theme to the same contrast rules.
  Shape and font are applied by `src/styles/options.css`, the one place `!important` is allowed.
- **Only `src/main.ts` and `src/obsidian`** import from `obsidian`.

## What is stored where

Plain notes in the vault, in the folder named in settings (default `Focus`): one note per task
under `tasks/`, with its fields as properties; `appointments.md`; `island.md`; `tray.md` for lines
added from outside; `timer.md` while a timer runs (its real start and end, so time is reckoned
from the clock and survives Obsidian closing); a log per day under `log/`. Settings, including the assistant's key, are in
the plugin's own data file inside the vault.

## Things that are easy to get wrong

- Styles must stay nested under `.focus`. Obsidian styles every `button` and `input`; the reset in
  `base.css` is deliberately weak (`:where`) so component classes can restyle.
- Sheets sit beside the scroller, not inside it, so they stay put while the page scrolls.
- Imports use explicit `.ts` and `.tsx` extensions and `import type`, because the tests run by
  type stripping.
- A component that subscribes to the session must read its state once after subscribing; the
  session can change between first render and the effect.
- The preview with sample data hides empty-state problems. Test from `?empty=1`.
