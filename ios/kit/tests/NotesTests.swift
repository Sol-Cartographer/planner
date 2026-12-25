import Foundation
import Synchronization
import Testing
@testable import FocusKit

struct NotesTests {
  private let room: Room
  private let notes: Notes

  init() throws {
    room = try Room()
    notes = Notes(in: room)
  }

  @Test func `every note in a folder is listed, at any depth`() throws {
    for path in ["tasks/Call mum.md", "tasks/home/deep/Paint.md", "archive/Old.md", "plan.md"] { try room.write(path) }
    #expect(try notes.list("tasks").sorted() == ["tasks/Call mum.md", "tasks/home/deep/Paint.md"])
  }

  @Test func `what is hidden or is no note is not listed`() throws {
    let others = ["tasks/picture.png", "tasks/.draft.md", "tasks/.hidden/Note.md", "tasks/folder.md/readme.txt"]
    for path in others { try room.write(path) }
    #expect(try notes.list("tasks") == [])
  }

  @Test func `a folder that is not there has no notes`() throws {
    #expect(try notes.list("tasks") == [])
  }

  @Test func `a folder that cannot be looked through is an error`() throws {
    try room.write("tasks/locked/Note.md")
    let locked = room.at("tasks/locked").path
    try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: locked)
    defer { try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: locked) }
    #expect(throws: (any Error).self) { try notes.list("tasks") }
  }

  @Test(arguments: ["Café.md", "100% #1? a:b.md", "ask 👩‍👩‍👧 “soon”.md"])
  func `a note is listed under the very name the page gave it`(name: String) async throws {
    _ = try await notes.swap("tasks/\(name)", was: nil, now: "text", Deadline())
    // By their bytes, because the page would not find its task under a name with the accent written apart.
    #expect(try notes.list("tasks").map { Data($0.utf8) } == [Data("tasks/\(name)".utf8)])
  }

  @Test(arguments: ["", "one\r\ntwo\n", "é 👩‍👩‍👧 \u{2028} \u{0}"])
  func `the whole text is read`(text: String) async throws {
    try room.write("a.md", text)
    #expect(try await notes.read("a.md", Deadline()).map { Data($0.utf8) } == Data(text.utf8))
  }

  @Test func `a note that is not there reads as null`() async throws {
    #expect(try await notes.read("tasks/a.md", Deadline()) == nil)
  }

  @Test func `a note that is there and is no text is an error`() async throws {
    try Data([0xFF, 0xFE]).write(to: room.at("a.md"))
    await #expect(throws: (any Error).self) { try await notes.read("a.md", Deadline()) }
  }

  @Test func `a byte-order mark at the beginning of a note does not reach the page`() async throws {
    try room.write("a.md", "\u{FEFF}text")
    #expect(try await notes.read("a.md", Deadline()) == "text")
  }

  @Test func `a byte-order mark stays when its note is rewritten`() async throws {
    try room.write("a.md", "\u{FEFF}old")
    #expect(try await notes.swap("a.md", was: "old", now: "new", Deadline()) == .done)
    #expect(room.text("a.md") == "\u{FEFF}new")
  }

  @Test func `a note that says what was expected is rewritten`() async throws {
    try room.write("a.md", "old")
    #expect(try await notes.swap("a.md", was: "old", now: "new", Deadline()) == .done)
    #expect(room.text("a.md") == "new")
  }

  @Test func `a note that says something else stays, and its text is given back`() async throws {
    try room.write("a.md", "theirs")
    #expect(try await notes.swap("a.md", was: "old", now: "new", Deadline()) == .says("theirs"))
    #expect(room.text("a.md") == "theirs")
  }

  @Test func `a note that is expected and is not there is not made`() async throws {
    #expect(try await notes.swap("a.md", was: "old", now: "new", Deadline()) == .says(nil))
    #expect(room.text("a.md") == nil)
  }

  @Test func `a new note is not written over one that is there`() async throws {
    try room.write("a.md", "theirs")
    #expect(try await notes.swap("a.md", was: nil, now: "new", Deadline()) == .says("theirs"))
  }

  @Test func `a new note gets the folders it needs`() async throws {
    #expect(try await notes.swap("log/2099/01.md", was: nil, now: "new", Deadline()) == .done)
    #expect(room.text("log/2099/01.md") == "new")
  }

  @Test func `two texts are not the same when only their accents are written differently`() async throws {
    try room.write("a.md", "Cafe\u{301}")
    #expect(try await notes.swap("a.md", was: "Caf\u{E9}", now: "new", Deadline()) != .done)
  }

  @Test func `a note that cannot be read is not written over`() async throws {
    let bytes = Data([0xFF, 0xFE])
    try bytes.write(to: room.at("a.md"))
    await #expect(throws: (any Error).self) { try await notes.swap("a.md", was: nil, now: "new", Deadline()) }
    #expect(try Data(contentsOf: room.at("a.md")) == bytes)
  }

  @Test func `a rewritten note keeps the day it was made`() async throws {
    try room.write("a.md", "old")
    let made = Date(timeIntervalSince1970: 1_000_000)
    let file = room.at("a.md").path
    try FileManager.default.setAttributes([.creationDate: made], ofItemAtPath: file)
    _ = try await notes.swap("a.md", was: "old", now: "new", Deadline())
    #expect(try FileManager.default.attributesOfItem(atPath: file)[.creationDate] as? Date == made)
  }

  @Test func `nobody ever finds half a note, or an empty one`() async throws {
    let texts = ["one ", "two "].map { String(repeating: $0, count: 20_000) }
    try room.write("a.md", texts[0])
    let isOver = Atomic(false)
    let reader = Task.detached { [room] in
      var isWhole = true
      while !isOver.load(ordering: .relaxed) {
        if let text = room.text("a.md") { isWhole = isWhole && texts.contains(text) }
      }
      return isWhole
    }
    for number in 0..<100 { _ = try await notes.swap("a.md", was: texts[number % 2], now: texts[(number + 1) % 2], Deadline()) }
    isOver.store(true, ordering: .relaxed)
    #expect(await reader.value)
  }
}
