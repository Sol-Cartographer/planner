import Foundation
import Synchronization
import Testing
@testable import FocusKit

struct ThoughtTests {
  private let room: Room
  private let folder: FolderInUse
  private let thoughts: Thoughts

  init() throws {
    room = try Room()
    try room.write("own/plan.md")
    folder = FolderInUse(own: room.at("own"), drawer: room.at("drawer"))
    thoughts = Thoughts(folder: folder, drawer: room.at("drawer"))
  }

  private func say(_ words: String) async throws -> Bool {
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
    #expect(try await say("Call the vet"))
    #expect(room.text("own/tray.md") == after)
  }

  @Test func `a thought is one line, however it was said`() async throws {
    _ = try await say("  Call\nthe   vet ")
    #expect(room.text("own/tray.md") == "- Call the vet\n")
  }

  @Test func `no words are no thought`() async throws {
    _ = try await say(" \n")
    #expect(room.text("own/tray.md") == nil)
  }

  @Test func `a thought goes to the folder the person picked`() async throws {
    try room.write("Vault/plan.md")
    _ = try folder.use(picked: room.at("Vault"))
    _ = try await say("Call the vet")
    #expect(room.text("Vault/tray.md") == "- Call the vet\n")
  }

  @Test func `thoughts that come at the same time are all in the tray, each of them once`() async throws {
    try await withThrowingTaskGroup(of: Bool.self) { group in
      for number in 10..<30 { group.addTask { try await say("Thought \(number)") } }
      try await group.waitForAll()
    }
    #expect(room.text("own/tray.md")?.split(separator: "\n").sorted() == (10..<30).map { "- Thought \($0)" })
  }

  // While the tray cannot be written

  @Test func `a thought is kept while iCloud has not brought the tray, and goes there with the next one`() async throws {
    try room.write("own/.tray.md.icloud", "not the tray")
    #expect(try await !say("Call the vet"))
    #expect(room.text("own/tray.md") == nil)
    try room.remove("own/.tray.md.icloud")
    try room.write("own/tray.md", "- Buy milk\n")
    #expect(try await say("Buy tea"))
    #expect(room.text("own/tray.md") == "- Buy milk\n- Call the vet\n- Buy tea\n")
  }

  @Test func `a thought is kept while the folder is out of reach`() async throws {
    try room.write("Vault/plan.md")
    _ = try folder.use(picked: room.at("Vault"))
    try room.remove("Vault")
    #expect(try await !say("Call the vet"))
    try room.write("Vault/plan.md")
    try await thoughts.bring(within: .seconds(10))
    #expect(room.text("Vault/tray.md") == "- Call the vet\n")
  }

  @Test func `a thought is kept until it is written, and not only until it is tried`() async throws {
    let own = room.at("own").path
    try FileManager.default.setAttributes([.posixPermissions: 0o555], ofItemAtPath: own)
    #expect(try await !say("Call the vet"))
    try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: own)
    #expect(try await say("Buy tea"))
    #expect(room.text("own/tray.md") == "- Call the vet\n- Buy tea\n")
  }

  @Test func `a thought that was kept and cannot be read stays, and does not hold up the others`() async throws {
    try room.write("drawer/thoughts/0.json", "no thought")
    #expect(try await say("Call the vet"))
    #expect(room.text("own/tray.md") == "- Call the vet\n")
    #expect(room.text("drawer/thoughts/0.json") == "no thought")
  }

  @Test func `a thought that is only just being written is left alone`() async throws {
    try room.write("drawer/thoughts/1.json.sb-5f2c", #""Call the vet""#)
    try await thoughts.bring(within: .seconds(10))
    #expect(room.text("own/tray.md") == nil)
  }

  @Test func `a thought is on the disk before the tray is waited for, because the app may end meanwhile`() async throws {
    let other = try await OtherWriter(room, "own/tray.md")
    async let caught = say("Call the vet")
    let waiting = Mutex<[String]?>(nil)
    await other.finish { [room] in
      waiting.withLock { $0 = try? FileManager.default.contentsOfDirectory(atPath: room.at("drawer/thoughts").path) }
    }
    _ = try await caught
    #expect(waiting.withLock { $0?.count } == 1)
  }

  @Test func `a thought is there twice, and no more often, when the app ended right after writing it`() async throws {
    try thoughts.keep("Call the vet")
    try room.write("own/tray.md", "- Call the vet\n")
    for _ in 1...3 { try await thoughts.bring(within: .seconds(10)) }
    #expect(room.text("own/tray.md") == "- Call the vet\n- Call the vet\n")
  }
}
