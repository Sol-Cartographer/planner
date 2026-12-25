# Handoff

Updated 25 December 2026. This is where work stands right now, for whoever picks it up next.
Keep it current and short; replace it, do not append to it.

## Where things stand

- **Released:** 0.1.0 to 0.5.0. The repo is public.
- **0.6.0 is under way on `main` and not released.** Done, with tests: the rules for urgency from 1 to
  10, mini tasks, lengths and time blocks; the reader for published calendars; the note saving,
  where every change is made to the note as it is at that moment; and the session, with the day,
  the mini tasks and an undo for whatever is taken away.
- **Next:** the screens for all of that (the card and its sheets, the Day screen, the Look options),
  and the Obsidian side (calendar setting, notes changed outside Focus, commands). Then a review by a
  second model, the release, and an iPhone app over the same notes.
- What the owner reports from real use comes before anything else.

## What the owner ruled last

- **24 Dec 2026:** urgency from 1 to 10; mini tasks that can be ticked off; about how long a task takes;
  a calendar with time blocks; a connection to the person's own calendar; an app a friend without
  Obsidian can use on an iPhone, with pings and a widget; Obsidian stays the first home.
- **24 Dec 2026, evening:** Focus follows Obsidian's design principles and gives the options Obsidian gives, and
  more. The code is written for a person to review (`AGENTS.md`).
- **Not decided, and only the owner can:** paying for Apple's developer membership, a web version at a
  public address, a licence for the repo (there is none).

## Checked, and how

- **In real Obsidian on the Mac, 0.3.0 only:** loading; Start and the seconds; closing the tab and coming
  back through `obsidian://focus` with the timer at the true time left; the win screen; Keep going; the
  day's log; and Obsidian's phone layout.
- **0.4.0 and 0.5.0** in tests and in the browser preview only.
- **0.6.0 so far, in tests:** 1568 of them. Notes of every awkward kind go through every change and are
  compared byte by byte; random sessions ran over in-memory notes that were edited behind Focus's back. In
  the preview, the present screens look and work on the new session as before.

## Never run for real

- `src/obsidian/vaultfiles.ts` in a real vault: that a moved note keeps the links to it, that trash lands
  in the vault's `.trash`, and a change to a note that is open with unsaved typing. Everything on an iPhone
  and through iCloud. In tests it runs over a stand-in for Obsidian's vault.
- `next.md` in Obsidian's Home Screen widget, and the README's steps for adding it.
- Notifications, a docked sidebar, "Send this line to Focus", the Shortcut hand-off, a real touch screen, a
  screen reader, and the assistant, which has never made a live call.
- The two Obsidian settings the README describes (Excluded files, the graph filter `-path:Focus`).

## Installing into a vault

`tools/install.sh "<vault path>"`. macOS may ask to let the terminal reach iCloud Drive. Obsidian goes on
running the old copy until Focus is turned off and on under Settings, Community plugins.

## Known rough edges

- A task keeps the day it was last started, not the hour, so a second block for it later that day can read as
  worked when it was not.
- An open task filed in a folder inside `tasks/` is hidden while the archive holds a finished one of the same name.
- If only the island's note cannot be written, a finished task is already marked done while the screen says the
  notes are as they were. Pressing again completes it.
- Opening fails when the island, tray, appointments, plan or timer note cannot be read. Only tasks have a stand-in.
- `next.md` is written only while Focus is open, and two devices both write it.
- "Not now" to the tidy question is asked again once in every new version.
- A device still on 0.3.0 reads only `tasks/`. Update both devices together.
- The whole archive is read at every opening. It grows without end.
- After "More to do" on the only card, a reload shows that card waiting again.
- Folio, Sill and Brace have no Calm / Full switch; Sill and Brace have no energy control.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
