# Changelog

## 0.6.0

Update every device, and start Obsidian again on each, before you add mini tasks: an older version that is still
running can write over them. Focus now needs Obsidian 1.8.7 or later.

- **Mini tasks.** A task can hold a list of small ones. The card shows only the next one, with a box to
  tick; the whole list is one tap away. In the note they are ordinary checkboxes.
- **How urgent, from 1 to 10**, with words beside each number, and **about how long** a task takes. Both can
  be left out, and a length nobody gave is never shown.
- **Day, a new screen.** Two weeks of what has a time, what is planned and what is free. Set time aside
  for a task from its card or from a free stretch of the day, let Focus plan it, move it, or lay the rest
  of today out again from now. A reminder comes when a block begins.
- **Your own calendar beside the plan.** Paste the private address of a Google, Apple or Outlook calendar in
  settings. Focus only reads it, and nothing of it is written into a note.
- **Undo for whatever takes something away**: a mini task, a block, an appointment, a task let go.
- **Let go of a task** without calling it done. Its note goes to the trash.
- **Look has more to choose from.** Match Obsidian's own colours and fonts, make a theme from three colours, give
  the light and the dark a theme each, use any font by its name, change the text size, and switch off
  the parts you do not use. A look can be copied and given away. `docs/theming.md` is for CSS snippets.
- **Commands** for everything a card can do, so each can have a hotkey, and "Make a table of my tasks" for
  Obsidian's Bases.
- **What you write in a note is yours.** Every change now touches only the words it is about, in the note as it
  is at that moment. Before, an open tab could write over a change made in the note meanwhile. The
  line from the win screen has a property of its own, `pick-up`; earlier versions kept it in the
  body of the note.
- **A start is not lost for asking.** After "I'm stuck", "Another" or "Not yet", the next start on that task that
  day pays what the first would have.
- **What you typed stays.** What is in a card's sheet or on the win screen is saved while you type, each time you pause,
  and when you leave or quit Obsidian. A half typed thought waits in the field, on whatever screen you come back to,
  until you catch it or take it out.
- **An assistant never costs you a word.** A thought is saved before the assistant is asked, and after twenty seconds
  without an answer it becomes a task as you typed it. Words that the new title leaves out stand in the note.
- **A double tap no longer runs past the next screen.** For a second after the large key changes what it does, a
  press on it does nothing.
- **Everything put away can be reached** in Full, Sill and Brace, eight at a time, by the day it comes back.
- Focus can be used by keyboard alone, and says aloud to a screen reader what happened to a card. Not yet tried
  with a real screen reader.
- Settings changed on one device are no longer written over by another that was open, and Focus follows its
  folder when you rename it.

## 0.5.0

- **Your next card on the Home Screen.** Focus keeps a note, `next.md`, that names the card in
  hand and its first step, for Obsidian's own "View a note" widget on iPhone to show. It never
  shows a count, a date or anything overdue. The README's iPhone section says how to add it.

## 0.4.0

The vault tidy: Focus keeps its own folder in order, so your graph and search stay yours.

- **Finished tasks move to `archive/`.** The note moves whole, under the same name, the moment the
  task is finished. To reopen one, clear its `done` property; Focus puts it back under `tasks/`.
- **The log is one note per month**, with a heading per day, written in plain words so it never
  makes a link or a tag.
- **One question before anything that already exists is moved.** It says how many finished notes
  and daily logs there are and that nothing is deleted. "Not now" leaves everything alone and is
  asked again at most once per version; the command "Tidy the Focus folder" asks whenever you like.
- Focus never changes Obsidian's own settings. The README describes the two that hide the archive
  and the log from search and the graph.
- **Look is always in reach.** Every design shows it in its first screen (in Folio it was only at
  the foot of the page), and the command "Focus: Look" opens it from anywhere.

## 0.3.0

- **Keep going.** The win screen offers 25 more minutes on the same card, counted and paid like a
  start. Stopping at the win is still a win.
- **The timer goes by the real clock and is kept in the vault.** Reopen Obsidian, on either
  device, and it shows the true time left.
- **"Did you get to it?"** A timer that ended while you were away asks once, and takes your word:
  yes pays and shows the win screen, "Not yet" puts the card back without comment. This replaces
  setting the card aside in silence.
- **The clock is three switches** in the Look sheet: minutes, seconds and the progress line, all
  on to begin with. They replace "Quiet clock".
- **`obsidian://focus`** opens Focus from a Home Screen icon or a Shortcut, and with `capture=`
  adds a thought.
- **Optional, for iPhone:** name an Apple Shortcut in settings and Start hands it the timer's
  length, so the phone's own Clock can ring while Obsidian is paused.
- In Full, a card that is running or being asked about offers a way back to it, not a dead key.

## 0.2.1

Every design was walked from an empty planner, at phone width and in a wide pane, and what that
turned up is fixed.

- Choosing a later card no longer makes the cards before it vanish for the day.
- Keys appear only when they can do something: no second Capture on an empty planner, no greyed
  "I'm stuck" or "Another". "One more" is offered whenever something is left to bring in.
- The large key no longer reads "Catch it" where it could only close the capture sheet. Capture
  opened in place (Instrument, Sill) has a Close, and Escape closes any open panel.
- Undo appears after putting off the last card, and goes once it would undo something else.
- Full uses the whole pane, from a narrow sidebar to a wide window, and opens at its top.
- Putty is readable on every design. Themes are now also tested for text on the page ground, and
  nothing is dimmed while the timer runs.
- A chosen button shape reaches Folio's Start bar; chosen fonts draw figures that read as figures.
- Long unbroken titles wrap; nothing scrolls sideways at 280px; small links have a full-size
  touch area; a sheet's title and Close stay put while it scrolls.
- Truthful words: the empty message when everything is put away, the island's next line, the
  status after editing a card.

## 0.2.0

- Three more designs, each drawn from a blank page: Folio, Sill and Brace.
- Nine more colour themes, three made for each new design (twenty-five in all).
- Button shape and font are now separate choices in the Look sheet, nine of each. A theme brings
  its own font, which can be overridden.
- The screen says how long there is until the next fixed thing today.
- A card says why it is first when it has no reason of its own.

## 0.1.1

- Every captured thought becomes a task at once; the main key saves what is being typed.
- "Already done", "Not today" (back tomorrow, with Undo) and editing a card in place.
- First steps chosen from the task's opening verb when no assistant is set up.
- "Another" never returns to a finished card and is not counted as avoidance.
- Full mode lists everything put away and has a form for appointments.
- New command: "Send this line to Focus", with a link back to the note.

## 0.1.0

- First test version: Calm and Full modes, three designs, sixteen themes, an optional assistant,
  reminders while Obsidian is open.
