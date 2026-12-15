# Handoff

Updated 15 December 2026, by the second architect chat. The next architect chat starts here.
Keep this file current and short; replace it, do not append to it.

## Where things stand

- Released: 0.1.0, 0.1.1, 0.2.0, 0.2.1 and 0.3.0 on GitHub (private repo, `main`).
- 0.2.1 is the result of walking all six designs and Full from an empty planner, at phone width
  and wide, and fixing what turned up. 0.3.0 adds "Keep going", the timer saved in the vault and
  asked about on return, the three clock switches, `obsidian://focus` and the optional Shortcut
  hand-off; see `CHANGELOG.md`. 584 tests pass.
- Next is the vault tidy, `docs/roadmap.md` item 2, which the owner has agreed to.
- The owner has only ever installed 0.1.0. Nothing after it has been used by a person in
  Obsidian, on the Mac or the iPhone.
- The assistant has never made a live call.

## Checked, and how

- In the browser preview only: every design from `?empty=1` and with sample data, at 375 and
  1280 wide, through capture, Start, running, win, stuck, Another, Not today and Undo, the pencil,
  Look and back; widths from 280 to 1600 and resizing without reload; contrast of every text in
  every state across all 25 themes, by a script in the page.
- 0.3.0's new screens the same way, using the preview's `?timer=running|expired|old`. The built
  plugin was also loaded against a stand-in for Obsidian (it starts and registers its view,
  commands and address); that stand-in is not in the repo.
- Never run for real: `obsidian://focus` and `capture=`, the Shortcut hand-off and its return,
  the Timer field on the settings page, and reading and writing `timer.md` in a vault.
- Not checked anywhere: Obsidian itself (a docked sidebar, the settings page, notifications,
  "Send this line to Focus"), the iPhone, a real touch screen, keyboard-only use, a screen reader,
  the timer reaching zero by itself, the "Sort the tray" state, shapes arch, pebble and square.

## What the owner asked for last

- Seconds shown by default, with minutes, seconds and the line each a switch.
- A timer that goes by real time and survives Obsidian being closed, with "Did you get to it?".
- The vault kept tidy (roadmap item 2), and things other people add pulled in (item 4).
- Work done by an architect who hands building to workers and keeps its own context under half.

## To install into the owner's vault

The vault is in iCloud, which macOS blocks for the Claude app, so the owner runs
`tools/install.sh "<vault path>"` in their own terminal, then reloads the plugin. iCloud carries
the plugin folder to the iPhone; there it is turned on under Settings, Community plugins.

## How the advisors are called

Neon: `agy -p "<brief>" --model gemini-pro-orchestrator-neon`, from a folder with no spaces in its
path. Astra, only when the owner names it: the `codex` program inside the ChatGPT app,
`codex --search exec -m gpt-6.3-astra -s read-only --skip-git-repo-check -o <file> "<brief>" < /dev/null`.
Briefs and replies are in `council/` (briefs 6 and 7 are the review and the timer).

## Known rough edges

- Each open view keeps its own copy of the island and writes it whole, so two devices that both
  pay a reward before syncing can overwrite one another's timber.
- "Reload from notes", or midnight passing, while the win screen is up drops back to the card.
- If `timer.md` cannot be written, that start's reward is not paid (the note is the claim).
- Folio, Sill and Brace have no Calm / Full switch; Sill and Brace have no energy control.
- In Sill a card kept with "More to do" cannot be reopened the same day.
- Full's two-column sets are balanced by the browser, so a module can change column as lists grow.
- The time-until line refreshes only when the screen redraws.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
