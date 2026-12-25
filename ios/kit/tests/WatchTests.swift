import Foundation
import Testing
@testable import FocusKit

@Suite(.timeLimit(.minutes(1)))
struct WatchTests {
  private let room: Room
  private let watch: Watch
  private let notes: Notes
  private let told = AsyncStream.makeStream(of: [String].self)

  init() throws {
    room = try Room()
    for path in ["tasks/a.md", "tasks/b.md", "plan.md"] { try room.write(path) }
    watch = Watch(root: room.url, trash: "Trash", pause: 0.05) { [told] in told.continuation.yield($0) }
    notes = Notes(in: room, watch: watch)
  }

  @Test func `what others changed, brought or took away is found`() throws {
    try room.write("tasks/a.md", "changed")
    try room.write("tasks/new.md")
    try room.remove("plan.md")
    #expect(watch.changes() == ["plan.md", "tasks/a.md", "tasks/new.md"])
  }

  @Test func `what others changed is found only once`() throws {
    try room.write("tasks/a.md", "changed")
    _ = watch.changes()
    #expect(watch.changes() == [])
  }

  @Test func `a change of Focus's own is no news`() async throws {
    _ = try await notes.swap("tasks/a.md", was: "text", now: "new", Deadline())
    _ = try await notes.swap("tasks/new.md", was: nil, now: "new", Deadline())
    _ = try await notes.move(from: "tasks/a.md", to: "archive/a.md", Deadline())
    _ = try await notes.trash("tasks/b.md", Deadline())
    try await notes.remove("plan.md", Deadline())
    #expect(watch.changes() == [])
  }

  @Test func `what another changed in a note is found also after Focus has moved it`() async throws {
    try room.write("tasks/a.md", "changed")
    _ = try await notes.move(from: "tasks/a.md", to: "archive/a.md", Deadline())
    #expect(watch.changes() == ["archive/a.md"])
  }

  @Test func `the notes of a folder that is out of reach are not taken for gone`() throws {
    try room.remove("")
    #expect(watch.changes() == [])
  }

  @Test func `a note is found once more when iCloud has brought it down`() throws {
    try room.write("tasks/.c.md.icloud")
    #expect(watch.changes() == ["tasks/c.md"])
    try room.remove("tasks/.c.md.icloud")
    try room.write("tasks/c.md")
    #expect(watch.changes() == ["tasks/c.md"])
  }

  @Test func `what happens in the trash is no news`() async throws {
    try room.write("Trash/c.md")
    _ = try await notes.trash("tasks/a.md", Deadline())
    try room.remove("Trash/a.md")
    #expect(watch.changes() == [])
  }

  @Test func `what happens together is told together`() async throws {
    watch.begin()
    defer { watch.end() }
    for path in ["tasks/a.md", "tasks/b.md"] {
      try room.write(path, "changed")
      watch.presentedSubitemDidChange(at: room.at(path))
    }
    #expect(await told.stream.next() == ["tasks/a.md", "tasks/b.md"])
  }

  @Test func `the phone says when something happens in the folder`() async throws {
    watch.begin()
    defer { watch.end() }
    // The same step as Focus's own, but by someone else.
    _ = try await Notes(in: room).move(from: "tasks/a.md", to: "archive/a.md", Deadline())
    #expect(await told.stream.next() == ["archive/a.md", "tasks/a.md"])
  }
}
