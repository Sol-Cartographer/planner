# Decisions

Each line is a ruling and the reason. Change the behaviour only by changing the ruling here.

## How it treats the person

- **No streaks, no overdue counts, nothing that decays.** Returning after a bad stretch must not
  be met with evidence of it. Progress (the island) only grows.
- **Rewards arrive after work, and pay most for starting, for facing something dreaded, and for
  coming back.** Finishing is not the only thing worth marking.
- **Every captured thought becomes a task at once, and the card on screen does not move.** One
  rule that is true the first time and every time. An earlier version hid thoughts in a tray and
  the planner looked broken.
- **While something is being typed, the largest key saves it.** A big key that discards is a trap.
  Where capture opens in a sheet, the sheet's own Save is that key and the key beneath keeps its
  ordinary words; it never promises a save it cannot perform.
- **A key is drawn only when it can do something.** No dead "I'm stuck" or "Another" beside an
  empty screen, no second Capture under the first. The key of a panel that is open closes it.
- **Choosing a later card brings it forward; it never skips the others.** A card passed over is
  still waiting, not done.
- **Undo is offered only while the line that announced "Not today" is still on screen.** Once the
  status or the run has changed, an Undo would undo something else.
- **Nothing a person reads is drawn below 4.5:1, in any theme or state.** Nothing is dimmed while
  the timer runs; a faint key reads as a dead one.
- **"Another" is not counted as avoidance.** Switching can mean no document, no privacy, no time.
  "Not today" is the explicit postponement and is what marks a task as dreaded (after two).
- **"Not today" means tomorrow, and can be undone.** A longer, unexplained absence reads as a bug.
- **A dreaded task that has never been started is shown as a two-minute look.**
- **A timer found long expired is set aside without celebration.** Elapsed time proves nothing.
- **A card says why it is first** when the person gave no reason of their own.
- **The day's edge is one quiet line** (time until the next fixed thing), not a clock to watch.

## How it is built

- **Tasks are notes.** The person owns their data and can link to it.
- **The assistant is optional and pluggable** (Claude, OpenAI, Gemini, local), with the person's
  own key. Everything works without it; first steps then come from rules.
- **Fonts come from the device.** The plugin downloads nothing.
- **Text is written on the page ground too**, so a theme's ink and muted colours must carry on
  ground, body, key and well. The theme test holds all of them; the shades mixed in `base.css`
  are held by a test of their own.
- **A screen sizes by its pane, never by the window.** Obsidian docks a view in a narrow sidebar
  on a wide screen. Container queries only; no viewport queries, `100vh` or fixed positioning.
- **Three designs follow the owner's brief for physical depth** (Instrument, Lantern, Cove);
  **three were drawn from a blank page** (Folio, Sill, Brace). All six share one engine.
- **Advisors' proposals that were declined:** cutting the modes, designs, themes and the island
  (the owner asked for all of them); importing every `- [ ]` checkbox in the vault (it would bury
  the planner in old lists).
