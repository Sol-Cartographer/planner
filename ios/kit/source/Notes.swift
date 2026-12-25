import Foundation

/**
 * The notes as files in one folder. Others work on the same files, Obsidian and iCloud among them, so each step is taken under
 * a file coordinator: nobody else reads or writes the note while it lasts. That keeps back only others. Focus itself takes one
 * step after the other, whichever call it came by.
 */
struct Notes: Sendable {
  private static let queue = {
    let queue = OperationQueue()
    queue.maxConcurrentOperationCount = 1
    return queue
  }()
  /// The byte-order mark, which some programs begin a text with. It stays in the file, and the page never sees it.
  private static let mark = Data([0xEF, 0xBB, 0xBF])

  let root: URL
  /// The folder in it for what is thrown away.
  let trash: String
  /// Knows how the page knows the notes, and hears of what Focus changes. There is none while there is no page.
  var watch: Watch?
  var sendFor: @Sendable (URL) -> Void = { try? FileManager.default.startDownloadingUbiquitousItem(at: $0) }

  func list(_ folder: String) throws -> [String] {
    try notes(under: file(folder)).map { "\(folder)/\($0)" }
  }

  func read(_ path: String, _ deadline: Deadline) async throws -> String? {
    let file = try file(path)
    try makeSureOfHaving(file)
    return try await coordinated([.readingIntent(with: file)], deadline) { _ in try text(of: file) }
  }

  func swap(_ path: String, was: String?, now: String, _ deadline: Deadline) async throws -> Swap {
    // Compared by their bytes, because for Swift “é” is the same as “e” with an accent after it.
    let expected = was.map { Data($0.utf8) }
    let found = try await rewrite(path, deadline) { text in text.map { Data($0.utf8) } == expected ? now : nil }
    return found.isRewritten ? .done : .says(found.text)
  }

  /// Rewrites a note in one step with reading it. `change` gets its text, nil for no note, and gives the new one, nil for none.
  func rewrite(
    _ path: String, _ deadline: Deadline, _ change: @escaping @Sendable (String?) -> String?
  ) async throws -> (text: String?, isRewritten: Bool) {
    let file = try file(path)
    try makeSureOfHaving(file)
    return try await coordinated([.writingIntent(with: file)], deadline) { _ in
      let text = try text(of: file)
      guard let new = change(text) else { return (text, false) }
      try put(new, in: file, path, deadline)
      return (text, true)
    }
  }

  func move(from: String, to: String, _ deadline: Deadline) async throws -> Bool {
    let old = try file(from), new = try file(to)
    try makeSureOfHaving(old)
    let both: [NSFileAccessIntent] = [
      .writingIntent(with: old, options: .forMoving), .writingIntent(with: new, options: .forReplacing),
    ]
    return try await coordinated(both, deadline) { coordinator in
      guard Stamp(of: old) != nil, Stamp(of: new) == nil else { return false }
      try deadline.commit()
      try makeFolder(for: new)
      try quietly { known in
        try FileManager.default.moveItem(at: old, to: new)
        known[to] = known.removeValue(forKey: from)
      }
      coordinator.item(at: old, didMoveTo: new)
      return true
    }
  }

  func trash(_ path: String, _ deadline: Deadline) async throws -> Bool {
    let name = try file(path).deletingPathExtension().lastPathComponent
    var place = "\(trash)/\(name).md"
    var number = 2
    while Stamp(of: try file(place)) != nil {
      place = "\(trash)/\(name) \(number).md"
      number += 1
    }
    return try await move(from: path, to: place, deadline)
  }

  func remove(_ path: String, _ deadline: Deadline) async throws {
    let file = try file(path)
    try makeSureOfHaving(file)
    try await coordinated([.writingIntent(with: file, options: .forDeleting)], deadline) { _ in
      guard Stamp(of: file) != nil else { return }
      try deadline.commit()
      try quietly { known in
        try FileManager.default.removeItem(at: file)
        known[path] = nil
      }
    }
  }

  /// The file of a path, which never leads out of the folder.
  private func file(_ path: String) throws -> URL {
    let parts = path.split(separator: "/", omittingEmptySubsequences: false)
    guard parts.allSatisfy({ !["", ".", ".."].contains($0) }) else { throw Failure("“\(path)” is not in the folder.") }
    return root.appending(path: path, directoryHint: .notDirectory)
  }

  /// A note that iCloud has not brought down is sent for, and is an error until it is here: waiting for it could take for ever.
  private func makeSureOfHaving(_ file: URL) throws {
    guard Stamp(of: file)?.isDown == false else { return }
    sendFor(file)
    throw Failure("iCloud has not brought this note yet.")
  }

  /// Nil when there is no note. One that is there and cannot be read is an error, because it would be written over.
  private func text(of file: URL) throws -> String? {
    guard Stamp(of: file) != nil else { return nil }
    let bytes = try Data(contentsOf: file).trimmingPrefix(Self.mark)
    guard let text = String(validating: bytes, as: UTF8.self) else { throw Failure("This note is not a text.") }
    return text
  }

  /// Writes the text aside and puts it in place in one step. What else belongs to the file stays, such as the day it was made.
  private func put(_ text: String, in file: URL, _ path: String, _ deadline: Deadline) throws {
    let files = FileManager.default
    let aside = try files.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: root, create: true)
    defer { try? files.removeItem(at: aside) }
    let fresh = aside.appending(path: file.lastPathComponent)
    let hasMark = files.contents(atPath: file.path)?.starts(with: Self.mark) == true
    try ((hasMark ? Self.mark : Data()) + Data(text.utf8)).write(to: fresh)

    try deadline.commit()
    try makeFolder(for: file)
    try quietly { known in
      if Stamp(of: file) == nil {
        try files.moveItem(at: fresh, to: file)
      } else {
        _ = try files.replaceItemAt(file, withItemAt: fresh)
      }
      known[path] = Stamp(of: file)
    }
  }

  private func makeFolder(for file: URL) throws {
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
  }

  /// Carries out a change of Focus's own, which is no news to the page.
  private func quietly(_ change: (inout [String: Stamp]) throws -> Void) throws {
    var nobody: [String: Stamp] = [:]
    if let watch { try watch.known.withLock { try change(&$0) } } else { try change(&nobody) }
  }

  /// Does `work` as soon as nobody else reads or writes these files. When the time is up it no longer waits for that.
  private func coordinated<Answer: Sendable>(
    _ files: [NSFileAccessIntent], _ deadline: Deadline, _ work: @escaping @Sendable (NSFileCoordinator) throws -> Answer
  ) async throws -> Answer {
    // `cancel` is the one thing that may be asked of a coordinator from anywhere.
    nonisolated(unsafe) let coordinator = NSFileCoordinator(filePresenter: watch)
    deadline.whenOver { coordinator.cancel() }
    return try await withCheckedThrowingContinuation { continuation in
      coordinator.coordinate(with: files, queue: Self.queue) { error in
        continuation.resume(with: Result { if let error { throw error } else { return try work(coordinator) } })
      }
    }
  }
}
