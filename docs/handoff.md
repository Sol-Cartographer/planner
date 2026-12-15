# Handoff

Updated 15 December 2026, by the chat that built the first versions. The next architect chat
starts here. Keep this file current and short; replace it, do not append to it.

## Where things stand

- Released: 0.1.0, 0.1.1 and 0.2.0 on GitHub (private repo, `main`). Nothing is uncommitted.
- The owner installed 0.1.0 in their vault and could not get going; 0.1.1 fixed the causes. They
  have not yet reinstalled, so nothing after 0.1.0 has been used by a person in Obsidian.
- Confirmed in the real Obsidian on the Mac: the plugin loads, opens, creates and opens a task.
  Not confirmed there: the settings page, notifications, "Send this line to Focus", the six
  designs other than Instrument, and anything on the iPhone.
- The assistant has never made a live call.

## Checked only lightly

- Folio, Sill and Brace (0.2.0) were each built by a worker from its designer's specification in
  `council/`, and each was looked at once in the preview: the waiting card, at phone width, in one
  theme. None has been checked while running, on the win screen, when empty, in a wide pane, with
  the other themes, or with a button shape or font applied. Do that first, starting from
  `?empty=1`, and fix what it turns up.
- The button-shape and font choices have tests for their data but were not looked at on screen.

## What the owner asked for last

- An architect chat that hands work to workers and keeps its own context under half.
- A tidy repo with nothing hidden or outside it, and rules only in `AGENTS.md`.
- The timer that keeps running while they work (`docs/roadmap.md`, item 1).

## To install into the owner's vault

The vault is in iCloud, which macOS blocks for the Claude app, so the owner runs the install
script themselves in their own terminal, passing the vault's path, then reloads the plugin.

## Known rough edges

- Folio, Sill and Brace have no Calm / Full switch; each carries its own sections instead and
  keeps a Look link. Sill and Brace also have no energy control, so the day's size cannot be
  changed from them.
- The time-until line refreshes only when the screen redraws.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
