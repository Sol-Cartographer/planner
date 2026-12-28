import Foundation
import Testing
@testable import FocusKit

/// When the folder with the notes is looked for, and what the page hears of that.
@MainActor
struct LookingTests {
  private let room: Room

  init() throws {
    room = try Room()
    for path in ["index.html", "own/tasks/Mine.md", "Vault/tasks/Theirs.md"] { try room.write(path) }
  }

  private func startedAnew() -> Phone {
    Phone(
      notes: room.at("own"), drawer: room.at("drawer"), shared: room.at("shared"), screen: PretendScreen(),
      centre: PretendCentre(), calendars: PretendCalendars())
  }

  private func tasks(_ phone: Phone) async throws -> String { try await phone.bridge.ask("files.list", ["folder": "tasks"]) }

  @Test func `the page is loaded at once, and what it asks about the notes waits until they are found`() async throws {
    let phone = startedAnew()
    #expect(phone.open(room.at("index.html")).isLoading)
    #expect(try await tasks(phone) == #"["tasks/Mine.md"]"#)
  }

  @Test func `a folder that was out of reach at the start is found as soon as it is back`() async throws {
    _ = try startedAnew().folder.use(picked: room.at("Vault"))
    try room.remove("Vault")
    let phone = startedAnew()
    _ = phone.open(room.at("index.html"))
    await #expect(throws: Failure.self) { try await tasks(phone) }
    try room.write("Vault/tasks/Theirs.md")
    #expect(try await tasks(phone) == #"["tasks/Theirs.md"]"#)
  }
}
