import Foundation
import Testing
@testable import FocusKit

struct FolderTests {
  private let room: Room
  private let folder: FolderInUse
  private var own: URL { room.at("own") }
  private var vault: URL { room.at("Vault/Focus") }

  init() throws {
    room = try Room()
    for path in ["own/tasks/Mine.md", "Vault/Focus/tasks/Theirs.md"] { try room.write(path) }
    folder = Self.started(in: room)
  }

  /// The folder as an app has it that has just started.
  private static func started(in room: Room) -> FolderInUse {
    let folder = FolderInUse(own: room.at("own"), drawer: room.at("drawer"))
    _ = try? folder.lookAgain(Deadline())
    return folder
  }

  @Test func `the notes are in the app's own folder at first`() throws {
    #expect(try folder.home() == Home(kind: .own, name: "Focus"))
    #expect(try folder.notes().list("tasks") == ["tasks/Mine.md"])
  }

  @Test func `a folder that the person picks is in use from then on`() throws {
    #expect(try folder.use(picked: vault) == Home(kind: .picked, name: "Focus"))
    #expect(try folder.notes().list("tasks") == ["tasks/Theirs.md"])
  }

  @Test func `a picked folder is remembered when the app starts again`() throws {
    _ = try folder.use(picked: vault)
    #expect(try Self.started(in: room).notes().list("tasks") == ["tasks/Theirs.md"])
  }

  @Test func `the person can go back to the app's own folder`() throws {
    _ = try folder.use(picked: vault)
    #expect(try folder.useOwn() == Home(kind: .own, name: "Focus"))
    #expect(try Self.started(in: room).notes().list("tasks") == ["tasks/Mine.md"])
  }

  @Test func `the folder stays when another one cannot be used`() throws {
    #expect(throws: (any Error).self) { try folder.use(picked: room.at("nowhere")) }
    #expect(try folder.home().kind == .own)
    #expect(try folder.notes().list("tasks") == ["tasks/Mine.md"])
  }

  @Test func `a folder out of reach is an error, and never an empty list`() throws {
    _ = try folder.use(picked: vault)
    try room.remove("Vault")
    #expect(throws: Failure.self) { try folder.notes() }
    #expect(throws: Failure.self) { try Self.started(in: room).notes() }
  }

  @Test func `a folder out of reach still has its name`() throws {
    _ = try folder.use(picked: vault)
    try room.remove("Vault")
    #expect(try folder.home() == Home(kind: .picked, name: "Focus"))
  }

  @Test func `a picked folder is found again after it was moved`() throws {
    _ = try folder.use(picked: vault)
    folder.leave()
    try FileManager.default.moveItem(at: vault, to: room.at("Moved"))
    _ = try folder.lookAgain(Deadline())
    #expect(try folder.notes().list("tasks") == ["tasks/Theirs.md"])
    #expect(try folder.home().name == "Moved")
  }

  @Test func `a folder that is found late does not take the place of one that was picked meanwhile`() throws {
    let (late, last) = (try folder.find(), try folder.notes().watch)
    _ = try folder.use(picked: vault)
    folder.use(late, insteadOf: last)
    #expect(try folder.notes().list("tasks") == ["tasks/Theirs.md"])
  }

  @Test func `the trash of the app's own folder can be seen`() async throws {
    _ = try await folder.notes().trash("tasks/Mine.md", Deadline())
    #expect(room.text("own/Trash/Mine.md") != nil)
  }

  @Test func `the trash of a picked folder is hidden, as Obsidian has it`() async throws {
    _ = try folder.use(picked: vault)
    _ = try await folder.notes().trash("tasks/Theirs.md", Deadline())
    #expect(room.text("Vault/Focus/.trash/Theirs.md") != nil)
  }
}
