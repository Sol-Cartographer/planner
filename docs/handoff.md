# Handoff

Updated 26 December 2026. This is where work stands right now, for whoever picks it up next.
Keep it current and short; replace it, do not append to it.

## Where things stand

- **Released:** 0.1.0 to 0.7.0. The repo is public. What each holds is in `CHANGELOG.md`.
- **On `main`, not released yet:** "Keep going" at a length that grows with the person, and thoughts that are caught while the
  timer runs: straight back to the step, and sorted once at the end. They go out as 0.8.0 once they were read by somebody who
  did not write them, and tried in Obsidian.
- **The iPhone app** over the same rules, screens and notes, for people without Obsidian: its page (`src/app`) and the phone's
  side without the screen (`ios/kit`) are here and tested. The shell around them, with the widget and the timer on the Lock
  Screen, is written but has never been built, because that needs Xcode.
- What the owner reports from real use comes before anything else.

## What the owner ruled last

- **24 Dec 2026:** urgency from 1 to 10; mini tasks that can be ticked off; about how long a task takes;
  a calendar with time blocks; a connection to the person's own calendar; an app a friend without
  Obsidian can use on an iPhone, with pings and a widget; Obsidian stays the first home.
- **24 Dec 2026, evening:** Focus follows Obsidian's design principles and gives the options Obsidian gives, and
  more. The code is written for a person to review (`AGENTS.md`).
- **25 Dec 2026:** no new way to put things off, ever; nothing that was asked for is hidden in a first week; any length can
  be typed, and how long Start runs can be set for all or for one task; the two things above that are not released yet.
- **Not decided, and only the owner can:** paying for Apple's developer membership, a web version at a
  public address, a licence for the repo (there is none).

## Checked, and how

- **0.7.0 in real Obsidian on the Mac**, 1.16.2, in a second copy with a vault of its own: the update from 0.6.0, the three
  new properties in Obsidian's own panel and changed by hand there, Undo and "Open again" with the note open beside, a light
  Obsidian with a dark Focus and the other way round, the settings, and quitting right after typing. 0.6.0 was tried the same
  way in more depth: every command, the table, a connected calendar, moved notes and their links, a window of its own.
- **In tests and in the browser preview:** notes of every awkward kind go through every change and are compared byte by
  byte; random sessions run over notes that are edited behind Focus's back; and all six designs were looked at from a
  pane of 280 by 480 to a whole window, with nothing in them and with a lot. Every key was tapped twice, by mouse and finger.
- **It was read by a second model** that had not seen the repo before, and what it found was fixed.

## Never run for real

- Anything since 0.3.0 on an iPhone, and through iCloud or Obsidian's own sync.
- The address of a real Google, Apple or Outlook calendar. The reader was tried on files as they write them.
- `next.md` in Obsidian's Home Screen widget, and the README's steps for adding it.
- Notifications, the Shortcut hand-off, a real touch screen, a screen reader, and the assistant, which has never
  made a live call.
- The two Obsidian settings the README describes (Excluded files, the graph filter `-path:Focus`).

## Installing into a vault

`tools/install.sh "<vault path>"` puts the newest release there, whatever is in this folder; with `--build` it puts
this folder there as it is, which nobody has tried yet. macOS may ask to let the terminal reach iCloud Drive. Obsidian
goes on running the old copy until Focus is turned off and on under Settings, Community plugins, or Obsidian is started
again; on every device, because a copy before 0.6.0 can write over mini tasks.

## Known rough edges

- A task keeps the day it was last started, not the hour, so a second block for it later that day can read as
  worked when it was not.
- An open task filed in a folder inside `tasks/` is hidden while the archive holds a finished one of the same name.
- An older version on another device finishes a task that comes back for good.
- "Make a table of my tasks" lists a task that is away until it comes back, and does not say so.
- In a docked pane Obsidian's status bar covers the lowest few pixels of the page and of a sheet.
- Obsidian shows a name that is meant for a screen reader as a tip under the pointer: "15 min" over the key "15".
- If only the island's note cannot be written, a finished task is already marked done while the screen says the
  notes are as they were. Pressing again completes it, without the reward. If only the plan cannot be written when a
  finish is taken back, the time that was set aside stays free.
- When another device chooses another Focus folder while a timer runs here, "I did it" pays nothing and says that
  the note is gone.
- An appointment that is half typed is lost when Focus goes. Everything else that is typed is kept or saved.
- A note that sync renames is, for Focus, one that is gone and a new one. Typing in its sheet goes on, and what was typed
  in the last moment before is lost.
- A note that is deleted while another is renamed to its name, within a third of a second, leaves its task listed
  twice until Focus opens again.
- With letters in a note's editor that Obsidian has not saved yet, and the same task changed in Focus in that moment,
  the editor can put the old words back, or Obsidian says that the note was "modified externally".
- Obsidian 1.16 shows its last screen for up to a second at the start, an open sheet of Focus included.
- Of several selected lines, "Send this line to Focus" takes the first as the title. "Make a table of my tasks" opens a
  new tab each time.
- `next.md` is written only while Focus is open, and two devices both write it.
- "Not now" to the tidy question is asked again once in every new version.
- The whole archive is read at every opening. It grows without end.
- After "More to do" on the only card, a reload shows that card waiting again.
- Folio, Sill and Brace have no Calm / Full switch; Sill and Brace have no energy control.
- In a pane 480 px high, the question how bad a dreaded task will be pushes Start below the first screen, except in Brace.
- `Brace` uses a `ResizeObserver` to draw its brace; watch it in Obsidian on iPhone.
