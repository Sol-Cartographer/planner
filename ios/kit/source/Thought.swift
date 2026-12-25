import Foundation

/**
 * Writes a thought caught by voice to the end of the tray, from where the page takes it. The app need not be open for that,
 * and if it is, the page hears of it as of a change by anyone else. `own` and `drawer` are the folders that `Phone` is given.
 * False when the tray cannot be written now. Then the thought is kept, and added with the next one or when Focus opens.
 */
public func catchThought(_ words: String, own: URL, drawer: URL) async throws -> Bool {
  let thought = words.split(whereSeparator: \.isWhitespace).joined(separator: " ")
  let thoughts = Thoughts(folder: FolderInUse(own: own, drawer: drawer), drawer: drawer)
  if !thought.isEmpty { try thoughts.keep(thought) }
  return (try? await thoughts.bring(within: .seconds(10))) != nil
}

/**
 * The thoughts on their way to the tray. Each has a file of its own until it is there, because the tray may be out of reach,
 * and the app may end while it waits for it.
 */
struct Thoughts: Sendable {
  let folder: FolderInUse
  let drawer: URL
  private var place: URL { drawer.appending(path: "thoughts") }

  func keep(_ thought: String) throws {
    try Kept(file: place.appending(path: "\(Date().timeIntervalSince1970) \(UUID().uuidString).json")).save(thought)
  }

  /// Puts them all at the end of the tray. When it cannot be written in time, they stay where they are.
  func bring(within limit: Duration) async throws {
    if waiting().isEmpty { return }
    try await inTime(limit) { deadline in
      try await offMain { try folder.find() }.rewrite("tray.md", deadline) { tray, write in
        // Looked for only now, because another may have brought them meanwhile.
        let waiting = waiting()
        if waiting.isEmpty { return }
        let lines = tray ?? ""
        let endsWell = lines.isEmpty || lines.utf8.last == UInt8(ascii: "\n")
        try write("\(lines)\(endsWell ? "" : "\n")\(waiting.map { "- \($0.thought)\n" }.joined())")
        // When the app ends right here, they come a second time. That is better than never.
        for (file, _) in waiting { try file.save(nil) }
      }
    }
  }

  /// The oldest first, because the names begin with their moment. A file that is still being written has another ending.
  private func waiting() -> [(file: Kept<String>, thought: String)] {
    let names = (try? FileManager.default.contentsOfDirectory(atPath: place.path)) ?? []
    return names.filter { $0.hasSuffix(".json") }.sorted().compactMap { name in
      let file = Kept<String>(file: place.appending(path: name))
      return (try? file.load()).map { (file, $0) }
    }
  }
}
