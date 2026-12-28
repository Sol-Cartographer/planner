import Foundation
import WidgetKit

// What the page gives along with a call.
private struct Folder: Decodable { let folder: String }
private struct Path: Decodable { let path: String }
private struct Rewriting: Decodable { let path: String, was: String?, now: String }
private struct Moving: Decodable { let from: String, to: String }
private struct Planned: Decodable { let pings: [Ping] }
private struct Handled: Decodable { let count: Int }
private struct RunningTimer: Decodable { let title: String, step: String, startsAt: String, endsAt: String, ring: Ping? }
private struct Days: Decodable { let from: String, to: String }
private struct Entries: Decodable { let entries: [WidgetEntry] }
private struct Settings: Decodable { let text: String }
private struct Copy: Decodable { let name: String, text: String }
private struct Feeling: Decodable { let what: Touch }
private struct Colours: Decodable { let ground: String, dark: Bool, follows: Bool }

/// Answers every call of the agreement. What each of them has to keep is said there.
extension Phone {
  func answerThePage() {
    answerAboutNotes()
    answerAboutPings()
    answerAboutCalendars()
    answerTheRest()
  }

  private func answerAboutNotes() {
    onNotes("files.list", Folder.self) { notes, input, _ in try await offMain { try notes.list(input.folder) } }
    onNotes("files.read", Path.self) { notes, input, deadline in try await notes.read(input.path, deadline) }
    onNotes("files.swap", Rewriting.self) { notes, input, deadline in
      try await notes.swap(input.path, was: input.was, now: input.now, deadline)
    }
    onNotes("files.move", Moving.self) { notes, input, deadline in
      try await notes.move(from: input.from, to: input.to, deadline)
    }
    onNotes("files.trash", Path.self) { notes, input, deadline in try await notes.trash(input.path, deadline) }
    onNotes("files.remove", Path.self) { notes, input, deadline in
      try await notes.remove(input.path, deadline)
      return Nothing()
    }

    bridge.answer("folder.current", Nothing.self) { [folder] _, _ in try folder.home() }
    bridge.answer("folder.pick", Nothing.self, waitsForPerson: true) { [folder, screen] _, _ in
      guard let picked = await screen.pickFolder() else { return nil as Home? }
      return try await offMain { try folder.use(picked: picked) }
    }
    bridge.answer("folder.useOwn", Nothing.self) { [folder] _, deadline in
      try deadline.commit()
      return try await offMain { try folder.useOwn() }
    }
  }

  private func onNotes<Input: Decodable & Sendable, Answer: Encodable & Sendable>(
    _ name: String, _ type: Input.Type, _ answer: @escaping @Sendable (Notes, Input, Deadline) async throws -> Answer
  ) {
    bridge.answer(name, type) { [weak self, folder] input, deadline in
      if (try? folder.notes()) == nil { await self?.lookForFolder() }
      return try await answer(folder.notes(), input, deadline)
    }
  }

  private func answerAboutPings() {
    bridge.answer("pings.allowed", Nothing.self) { [centre] _, _ in await centre.allowed() }
    bridge.answer("pings.ask", Nothing.self, waitsForPerson: true) { [centre] _, _ in
      try await centre.ask()
      return await centre.allowed()
    }
    bridge.carryOut("pings.set", Planned.self) { [pings] input, deadline in try await pings.plan(input.pings, deadline) }
    bridge.answer("pings.pressed", Nothing.self) { [pings] _, _ in try await pings.pressed() }
    bridge.carryOut("pings.done", Handled.self) { [pings] input, deadline in try await pings.done(input.count, deadline) }

    bridge.carryOut("timer.show", RunningTimer.self) { [pings, screen] input, deadline in
      let start = try WallClock.moment(input.startsAt), end = try WallClock.moment(input.endsAt)
      // The ring comes first, because there has to be one also when nothing can be shown.
      try await pings.ring(input.ring, at: end, deadline)
      // Its note may have been changed by hand or by a sync, and Swift ends the app at a range that ends before it starts.
      guard start <= end else { return await screen.hideTimer() }
      await screen.showTimer(input.title, step: input.step, time: start...end)
    }
    bridge.carryOut("timer.hide", Nothing.self) { [pings, screen] _, deadline in
      try await pings.takeBackRing(deadline)
      await screen.hideTimer()
    }
  }

  private func answerAboutCalendars() {
    bridge.answer("calendar.allowed", Nothing.self) { [calendars] _, _ in calendars.allowed() }
    bridge.answer("calendar.ask", Nothing.self, waitsForPerson: true) { [calendars] _, _ in
      try await calendars.ask()
      return calendars.allowed()
    }
    bridge.answer("calendar.choose", Nothing.self, waitsForPerson: true) { [calendars, chosen = chosenCalendars, screen] _, _ in
      // The list would be empty, and then no calendar would count from then on.
      guard calendars.allowed() == .yes else { throw Failure("Focus may not read the calendar.") }
      if let picked = await screen.pickCalendars(ticked: try? chosen.load()) { try chosen.save(picked) }
      return Nothing()
    }
    bridge.answer("calendar.read", Days.self) { [calendars, chosen = chosenCalendars, clock] input, _ in
      try await offMain { try Outside(in: calendars, chosen: chosen.load(), from: input.from, to: input.to, by: clock) }
    }
  }

  private func answerTheRest() {
    bridge.carryOut("widget.set", Entries.self) { [widget] input, deadline in
      try deadline.commit()
      try widget.put(input.entries)
      WidgetCenter.shared.reloadAllTimelines()
    }
    bridge.answer("settings.load", Nothing.self) { [settings] _, _ in try settings.load() }
    bridge.carryOut("settings.save", Settings.self) { [settings] input, deadline in
      try deadline.commit()
      try settings.save(input.text)
    }

    bridge.answer("copy.share", Copy.self, waitsForPerson: true) { [screen] input, _ in
      // In a folder of its own, because the file goes out under the name that it has here.
      let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      defer { try? FileManager.default.removeItem(at: folder) }
      let file = folder.appending(path: input.name)
      try Data(input.text.utf8).write(to: file)
      return await screen.share(file)
    }
    bridge.answer("copy.pick", Nothing.self, waitsForPerson: true) { [screen] _, _ in
      guard let file = await screen.pickFile() else { return nil as String? }
      return try String(contentsOf: file, encoding: .utf8)
    }

    bridge.carryOut("phone.feel", Feeling.self) { [screen] input, deadline in
      try deadline.commit()
      await screen.feel(input.what)
    }
    bridge.carryOut("phone.keyboard", Nothing.self) { [weak self] _, deadline in
      try deadline.commit()
      await self?.giveKeyboard()
    }
    bridge.carryOut("phone.openSettings", Nothing.self) { [screen] _, deadline in
      try deadline.commit()
      await screen.openSettings()
    }
    bridge.carryOut("phone.dress", Colours.self) { [screen] input, deadline in
      try deadline.commit()
      await screen.dress(input.ground, isDark: input.dark, followsPhone: input.follows)
    }
  }
}
