import Foundation
import Testing
@testable import FocusKit

struct MovingTests {
  private let room: Room
  private let notes: Notes

  init() throws {
    room = try Room()
    notes = Notes(in: room)
  }

  @Test func `a note is moved, into a folder that is made for it`() async throws {
    try room.write("tasks/a.md", "text")
    #expect(try await notes.move(from: "tasks/a.md", to: "archive/a.md", Deadline()))
    #expect(room.text("tasks/a.md") == nil)
    #expect(room.text("archive/a.md") == "text")
  }

  @Test func `a note that is not there is not moved`() async throws {
    #expect(try await !notes.move(from: "tasks/a.md", to: "archive/a.md", Deadline()))
  }

  @Test func `a note is not moved to a place that is taken`() async throws {
    try room.write("tasks/a.md", "mine")
    try room.write("archive/a.md", "theirs")
    #expect(try await !notes.move(from: "tasks/a.md", to: "archive/a.md", Deadline()))
    #expect(room.text("tasks/a.md") == "mine")
    #expect(room.text("archive/a.md") == "theirs")
  }

  @Test func `what is thrown away lies in the trash, under a name that was free`() async throws {
    for text in ["one", "two", "three"] {
      try room.write("tasks/a.md", text)
      #expect(try await notes.trash("tasks/a.md", Deadline()))
    }
    #expect(["Trash/a.md", "Trash/a 2.md", "Trash/a 3.md"].map(room.text) == ["one", "two", "three"])
  }

  @Test func `a note that is not there is not thrown away`() async throws {
    #expect(try await !notes.trash("tasks/a.md", Deadline()))
  }

  @Test func `a removed note is gone for good`() async throws {
    try room.write("timer.md")
    try await notes.remove("timer.md", Deadline())
    #expect(try FileManager.default.contentsOfDirectory(atPath: room.url.path) == [])
  }

  @Test func `to remove a note that is not there is no error`() async throws {
    try await notes.remove("timer.md", Deadline())
  }

  @Test(arguments: ["", "/etc/a.md", "../a.md", "tasks/../../a.md", "tasks//a.md", "./a.md"])
  func `no path leads out of the folder`(path: String) async throws {
    #expect(throws: Failure.self) { try notes.list(path) }
    await #expect(throws: Failure.self) { try await notes.read(path, Deadline()) }
    await #expect(throws: Failure.self) { try await notes.swap(path, was: nil, now: "new", Deadline()) }
    await #expect(throws: Failure.self) { try await notes.move(from: "a.md", to: path, Deadline()) }
    await #expect(throws: Failure.self) { try await notes.trash(path, Deadline()) }
    await #expect(throws: Failure.self) { try await notes.remove(path, Deadline()) }
  }
}
