import Foundation
import Testing
@testable import FocusKit

/// When the folder with the notes is looked for, and what the page hears of that.
@MainActor
struct LookingTests {
  private let room: Room
  private let page = PretendPage()

  init() throws {
    room = try Room()
    for path in ["index.html", "own/tasks/Mine.md", "Vault/tasks/Theirs.md"] { try room.write(path) }
  }

  private func startedAnew() -> Phone {
    Phone(
      notes: room.at("own"), drawer: room.at("drawer"), shared: room.at("shared"), screen: PretendScreen(),
      centre: PretendCentre(), calendars: PretendCalendars(), bridge: Bridge(pause: .milliseconds(10)))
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

  @Test func `an app that leaves again before it has looked tells the page nothing, and all of it at the next return`() async throws {
    let phone = startedAnew()
    phone.teller.run = page.run
    phone.teller.pageHasLoaded()
    _ = try await tasks(phone)
    let leaving = Task { await phone.left() }
    await page.settle()
    try room.write("own/tasks/Mine.md", "changed")

    let coming = Task { await phone.cameBack() }
    let leavingAgain = Task { await phone.left() }
    for step in [leaving, coming, leavingAgain] { await step.value }
    await page.settle()
    #expect(page.heard == [])
    let watch = try phone.folder.notes().watch
    #expect(!NSFileCoordinator.filePresenters.contains { $0 === watch })

    await phone.cameBack()
    await page.settle()
    #expect(page.heard == ["filesChanged", "front"])
  }
}
