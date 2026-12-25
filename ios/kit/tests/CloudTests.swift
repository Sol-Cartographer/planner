import Foundation
import Synchronization
import Testing
@testable import FocusKit

/// What iCloud was asked to bring down.
private final class Sent: Sendable {
  let files = Mutex<[URL]>([])
}

/// With a note that iCloud has not brought down: its stand-in is all there is of it.
struct CloudTests {
  private let room: Room
  private let notes: Notes
  private let sentFor = Sent()

  init() throws {
    room = try Room()
    try room.write("tasks/.Call mum.md.icloud", "not the note")
    var notes = Notes(in: room)
    notes.sendFor = { [sentFor] file in sentFor.files.withLock { $0.append(file) } }
    self.notes = notes
  }

  @Test func `a note that is not down is listed`() throws {
    #expect(try notes.list("tasks") == ["tasks/Call mum.md"])
  }

  @Test func `a note is listed once while it takes the place of its stand-in`() throws {
    try room.write("tasks/Call mum.md")
    #expect(try notes.list("tasks") == ["tasks/Call mum.md"])
  }

  @Test func `a note that is not down is an error to read, and not a missing one`() async throws {
    await #expect(throws: Failure.self) { try await notes.read("tasks/Call mum.md", Deadline()) }
  }

  @Test func `a note that is not down is sent for`() async throws {
    _ = try? await notes.read("tasks/Call mum.md", Deadline())
    #expect(sentFor.files.withLock { $0 } == [room.at("tasks/Call mum.md")])
  }

  @Test func `a note that is not down is not written over`() async throws {
    await #expect(throws: Failure.self) { try await notes.swap("tasks/Call mum.md", was: nil, now: "new", Deadline()) }
    #expect(room.text("tasks/Call mum.md") == nil)
  }

  @Test func `a note that is not down takes its place, so that no other is moved there`() async throws {
    try room.write("archive/Call mum.md")
    #expect(try await !notes.move(from: "archive/Call mum.md", to: "tasks/Call mum.md", Deadline()))
  }

  @Test func `a note that is not down cannot be moved, thrown away or removed`() async throws {
    let path = "tasks/Call mum.md"
    await #expect(throws: Failure.self) { try await notes.move(from: path, to: "archive/Call mum.md", Deadline()) }
    await #expect(throws: Failure.self) { try await notes.trash(path, Deadline()) }
    await #expect(throws: Failure.self) { try await notes.remove(path, Deadline()) }
  }
}
