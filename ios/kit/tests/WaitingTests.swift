import Foundation
import Synchronization
import Testing
@testable import FocusKit

/// With someone else at work on the same note, or Focus itself.
@Suite(.timeLimit(.minutes(1)))
struct WaitingTests {
  private let room: Room
  private let notes: Notes

  init() throws {
    room = try Room()
    notes = Notes(in: room)
  }

  @Test func `a swap waits for whoever is writing the note, and sees what they wrote`() async throws {
    try room.write("a.md", "old")
    let other = try await OtherWriter(room, "a.md")
    async let swap = notes.swap("a.md", was: "old", now: "new", Deadline())
    await other.finish { [room] in try? room.write("a.md", "theirs") }
    #expect(try await swap == .says("theirs"))
  }

  @Test func `a note that someone took away while Focus waited for it reads as null`() async throws {
    try room.write("a.md", "old")
    let other = try await OtherWriter(room, "a.md")
    async let text = notes.read("a.md", Deadline())
    await other.finish { [room] in try? room.remove("a.md") }
    #expect(try await text == nil)
  }

  @Test func `a note that someone has open is read with what they had not saved yet`() async throws {
    try room.write("a.md", "old")
    let editor = Editor(of: room.at("a.md"), unsaved: "theirs")
    defer { NSFileCoordinator.removeFilePresenter(editor) }
    #expect(try await notes.read("a.md", Deadline()) == "theirs")
  }

  @Test func `a swap that ran out of time while it waited writes nothing afterwards`() async throws {
    try room.write("a.md", "old")
    let other = try await OtherWriter(room, "a.md")
    await #expect(throws: Failure.self) {
      try await inTime(.milliseconds(50)) { [notes] in try await notes.swap("a.md", was: "old", now: "new", $0) }
    }
    await other.finish()
    // Whoever comes next has to wait until the swap has let go of the note.
    #expect(try await notes.read("a.md", Deadline()) == "old")
  }

  @Test func `the waiting itself ends when the time is up, not only the wait for its answer`() async throws {
    let other = try await OtherWriter(room, "a.md")
    let (ends, end) = AsyncStream.makeStream(of: Bool.self)
    _ = try? await inTime(.milliseconds(50)) { [notes] deadline in
      defer { end.yield(true) }
      _ = try await notes.read("a.md", deadline)
    }
    #expect(await ends.next() == true)
    await other.finish()
  }

  @Test func `a note that is thrown away while Focus is still rewriting it stays gone`() async throws {
    try room.write("a.md", "old")
    let notes = Notes(in: room, watch: Watch(root: room.url, trash: "Trash") { _ in })
    let (begun, begin) = AsyncStream.makeStream(of: Bool.self)
    let isToFinish = DispatchSemaphore(value: 0)
    async let rewriting: Void = notes.rewrite("a.md", Deadline()) { _, write in
      begin.yield(true)
      isToFinish.wait()
      try write("new")
    }
    _ = await begun.next()
    async let isThrownAway = notes.trash("a.md", Deadline())
    // Time enough for what should wait and does not.
    try await Task.sleep(for: .milliseconds(100))
    isToFinish.signal()
    _ = try await (rewriting, isThrownAway)
    #expect(room.text("a.md") == nil)
    #expect(room.text("Trash/a.md") == "new")
  }
}

/// Somebody else who is at work on a note, and holds on to it until told to finish.
final class OtherWriter: Sendable {
  private let lastStep = Mutex<@Sendable () -> Void>({})
  private let isToFinish = DispatchSemaphore(value: 0)

  init(_ room: Room, _ path: String) async throws {
    let file = room.at(path)
    await withCheckedContinuation { hasBegun in
      DispatchQueue.global().async { [self] in
        NSFileCoordinator().coordinate(writingItemAt: file, error: nil) { _ in
          hasBegun.resume()
          isToFinish.wait()
          lastStep.withLock { $0 }()
        }
      }
    }
  }

  /// Not at once, so that whoever should wait for it and does not is done by then.
  func finish(with lastStep: @escaping @Sendable () -> Void = {}) async {
    try? await Task.sleep(for: .milliseconds(100))
    self.lastStep.withLock { $0 = lastStep }
    isToFinish.signal()
  }
}

/// Somebody else who has a note open, and saves it only when asked to.
private final class Editor: NSObject, NSFilePresenter, Sendable {
  let presentedItemURL: URL?
  let presentedItemOperationQueue = OperationQueue()
  private let unsaved: String

  init(of note: URL, unsaved: String) {
    presentedItemURL = note
    self.unsaved = unsaved
    super.init()
    NSFileCoordinator.addFilePresenter(self)
  }

  func savePresentedItemChanges(completionHandler: @escaping @Sendable ((any Error)?) -> Void) {
    try? Data(unsaved.utf8).write(to: presentedItemURL!)
    completionHandler(nil)
  }
}
