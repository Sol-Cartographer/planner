# Handoff

Updated 29 December 2026. This is where work stands right now, for whoever picks it up next.
Keep it current and short; replace it, do not append to it.

## Where things stand

- **Released:** 0.1.0 to 0.10.0. The repo is public. What each holds is in `CHANGELOG.md`.
- **The iPhone app** over the same rules, screens and notes, for people without Obsidian: its page (`src/app`), the phone's side
  without the screen (`ios/kit`), and the app and its widgets around them. It runs in the simulator and has never been on an
  iPhone. It is not in the App Store. `npm run phone` puts it onto one's own, and the README says what that takes.
- **Ringing while Obsidian is closed** (0.9.0): Focus keeps `rings.json`, and the shortcut “Focus rings” makes reminders of it.
  Its source is in `tools/shortcut`; the file itself has to be signed by Apple and is neither here nor in a release. An urgent
  reminder made by hand has rung on a real iPhone, locked and on silent. The shortcut has run there by itself as Obsidian was
  left, and set the whole list within seconds. That one of its own reminders rings there has not been seen yet.
- **"Empty your head"** (0.10.0) makes tasks of everything on somebody's mind. Next for it: tomorrow laid out in the evening, and
  a way in for the AI apps people have already.
- What the owner reports from real use comes before anything else.

## What the owner ruled last

- **24 Dec 2026:** urgency from 1 to 10; mini tasks that can be ticked off; about how long a task takes;
  a calendar with time blocks; a connection to the person's own calendar; an app a friend without
  Obsidian can use on an iPhone, with pings and a widget; Obsidian stays the first home.
- **24 Dec 2026, evening:** Focus follows Obsidian's design principles and gives the options Obsidian gives, and
  more. The code is written for a person to review (`AGENTS.md`).
- **25 Dec 2026:** no new way to put things off, ever; nothing that was asked for is hidden in a first week; any length can
  be typed, and how long Start runs can be set for all or for one task; a "Keep going" that grows with the person, and the
  way straight back to the step after a caught thought.
- **Not decided, and only the owner can:** paying for Apple's developer membership, a web version at a
  public address, a licence for the repo (there is none).

## Checked, and how

- **0.10.0 in real Obsidian on the Mac**, 1.16.2, in the same second copy: "Empty your head" with a pretended assistant that was
  slow, failed and answered nonsense, a reload while tasks were added, and the settings of 0.9.0. What it asks was tried with a
  small Claude model, outside Focus, on twelve invented heaps: it made up no task.
- **0.9.0 in real Obsidian on the Mac**, 1.16.2, in the same second copy: nothing changes for whoever does not switch the ringing
  on; the list is written once for each change, and is whole after quitting a tenth of a second later; the settings; the line
  on the Day; and the foot of the page in Obsidian's emulation of a phone and a tablet.
- **0.8.0 in real Obsidian on the Mac**, 1.16.2, in a second copy with a vault of its own: the update from 0.7.0, both lengths
  of the timer in the settings and changed by hand in the note, a thought caught in the middle of a stretch with the task's note
  open beside, two panes that reach zero together, the foot of the page and of every sheet in all six designs, and quitting
  in the middle of a stretch with a thought half typed. 0.7.0 was tried the same way, with a light Obsidian round a dark Focus
  and the other way round, and 0.6.0 in more depth: every command, the table, a connected calendar, moved notes and their
  links, a window of its own.
- **In tests and in the browser preview:** notes of every awkward kind go through every change and are compared byte by
  byte; random sessions run over notes that are edited behind Focus's back; and all six designs were looked at from a
  pane of 280 by 480 to a whole window, with nothing in them and with a lot. Every key was tapped twice, by mouse and finger.
- **It was read by a second model** that had not seen the repo before, and what it found was fixed.

## Never run for real

- The shortcut's run every morning on a real iPhone, its alarm, and what iCloud does to the list between two devices. In the
  simulator it ran by hand and as an app was left, also on a locked phone, and rang as an ordinary notification. On a Mac it
  has not run at all; it is meant to be started there by the Mac's own automation for a changed file.
- Anything since 0.3.0 on an iPhone, and through iCloud or Obsidian's own sync.
- The iPhone app on an iPhone: `npm run phone`, how long a start takes, notes in iCloud, the pings and the timer after a restart,
  and what a locked phone shows.
- The address of a real Google, Apple or Outlook calendar. The reader was tried on files as they write them.
- `next.md` in Obsidian's Home Screen widget, and the README's steps for adding it.
- Notifications, the Shortcut hand-off, a real touch screen, a screen reader, and the assistant, which has never
  made a live call from Focus.
- The two Obsidian settings the README describes (Excluded files, the graph filter `-path:Focus`).

## Installing into a vault

`tools/install.sh "<vault path>"` puts the newest release there, whatever is in this folder; with `--build` it puts
this folder there as it is, which nobody has tried yet. macOS may ask to let the terminal reach iCloud Drive. Obsidian
goes on running the old copy until Focus is turned off and on under Settings, Community plugins, or Obsidian is started
again; on every device, because a copy before 0.6.0 can write over mini tasks.

## Known rough edges

- A timer that is given up while Obsidian stays in front still rings, because the shortcut runs only once Obsidian is left.
- After choosing another folder for the notes, the shortcut goes on reading the old one until it is told in the Shortcuts app.
- Reminders has keys of its own to be reminded later. A ring put off that way goes at the next run of the shortcut.
- A task keeps the day it was last started, not the hour, so a second block for it later that day can read as
  worked when it was not.
- An open task filed in a folder inside `tasks/` is hidden while the archive holds a finished one of the same name.
- An older version on another device finishes a task that comes back for good.
- A table of tasks made by 0.7.0 or before does not say of one that is away when it is back. Deleted and made again, it does.
- With Focus open in two tabs, "Time is up" comes twice.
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
