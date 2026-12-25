import Testing
@testable import FocusKit

struct ThoughtTests {
  private let room: Room

  init() throws {
    room = try Room()
    try room.write("own/plan.md")
  }

  private func say(_ words: String) async throws {
    try await catchThought(words, own: room.at("own"), drawer: room.at("drawer"))
  }

  @Test(arguments: [
    (nil, "- Call the vet\n"),
    ("- Buy tea\n", "- Buy tea\n- Call the vet\n"),
    ("- Buy tea", "- Buy tea\n- Call the vet\n"),
    ("- Buy tea\r\n", "- Buy tea\r\n- Call the vet\n"),
  ])
  func `a thought becomes the last line of the tray`(before: String?, after: String) async throws {
    if let before { try room.write("own/tray.md", before) }
    try await say("Call the vet")
    #expect(room.text("own/tray.md") == after)
  }

  @Test func `a thought is one line, however it was said`() async throws {
    try await say("  Call\nthe   vet ")
    #expect(room.text("own/tray.md") == "- Call the vet\n")
  }

  @Test func `no words are no thought`() async throws {
    try await say(" \n")
    #expect(room.text("own/tray.md") == nil)
  }

  @Test func `a thought goes to the folder the person picked`() async throws {
    try room.write("Vault/plan.md")
    let folder = FolderInUse(own: room.at("own"), drawer: room.at("drawer"))
    _ = try folder.use(picked: room.at("Vault"))
    try await say("Call the vet")
    #expect(room.text("Vault/tray.md") == "- Call the vet\n")
  }

  @Test func `two thoughts at once are both kept`() async throws {
    async let one: Void = say("Call the vet")
    async let two: Void = say("Buy tea")
    _ = try await (one, two)
    #expect(room.text("own/tray.md")?.split(separator: "\n").sorted() == ["- Buy tea", "- Call the vet"])
  }
}
