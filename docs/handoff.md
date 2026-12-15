# Handoff

Updated 15 December 2026, by the chat that built the first versions. The next architect chat
starts here. Keep this file current and short; replace it, do not append to it.

## Where things stand

- Released: 0.1.0 and 0.1.1 on GitHub (private repo, `main`). 0.2.0 is being finished: see
  "In flight" below.
- The owner installed 0.1.0 in their vault and could not get going; 0.1.1 fixed the causes. They
  have not yet reinstalled, so nothing after 0.1.0 has been used by a person in Obsidian.
- Confirmed in the real Obsidian on the Mac: the plugin loads, opens, creates and opens a task.
  Not confirmed there: the settings page, notifications, "Send this line to Focus", the six
  designs other than Instrument, and anything on the iPhone.
- The assistant has never made a live call.

## In flight

- Folio and Brace are wired in and looked right in the preview at phone width. Neither has been
  checked while running, on the win screen, when empty, or in a wide pane.
- Sill is being built by a worker into `src/ui/calm/Sill.tsx` and `src/styles/sill.css`. When
  those exist: add it the way `docs/architecture.md` describes, check it, then release 0.2.0.
- Uncommitted work is everything since 0.1.1.

## What the owner asked for last

- An architect chat that hands work to workers and keeps its own context under half.
- A tidy repo with nothing hidden or outside it, and rules only in `AGENTS.md`.
- The timer that keeps running while they work (`docs/roadmap.md`, item 1).

## To install into the owner's vault

The vault is in iCloud, which macOS blocks for the Claude app, so the owner runs the install
script themselves in their own terminal, passing the vault's path, then reloads the plugin.

## Known rough edges

- In a design without the Calm / Full switch (Folio, Brace), the fuller view is reached from
  "see all" or its own sections; check each still offers the Look sheet.
- The time-until line refreshes only when the screen redraws.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
