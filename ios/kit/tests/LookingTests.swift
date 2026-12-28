import Foundation
import Testing
@testable import FocusKit

/// When the folder with the notes is looked for, and what the page hears of that.
@MainActor
struct LookingTests {
  private let room: Room

  init() throws {
    room = try Room()
    for path in ["index.html", "own/tasks/Mine.md"] { try room.write(path) }
  }

  private func tasks(_ phone: Phone) async throws -> String { try await phone.bridge.ask("files.list", ["folder": "tasks"]) }

  @Test func `the page is loaded at once, and what it asks about the notes waits until they are found`() async throws {
    let phone = Phone(
      notes: room.at("own"), drawer: room.at("drawer"), shared: room.at("shared"), screen: PretendScreen(),
      centre: PretendCentre(), calendars: PretendCalendars())
    #expect(phone.open(room.at("index.html")).isLoading)
    #expect(try await tasks(phone) == #"["tasks/Mine.md"]"#)
  }
}
