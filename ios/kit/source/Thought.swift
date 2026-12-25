import Foundation

/**
 * Writes a thought caught by voice to the end of the tray, from where the page takes it. The app need not be open for that,
 * and if it is, the page hears of it as of a change by anyone else. `own` and `drawer` are the folders that `Phone` is given.
 */
public func catchThought(_ words: String, own: URL, drawer: URL) async throws {
  let thought = words.split(whereSeparator: \.isWhitespace).joined(separator: " ")
  if thought.isEmpty { return }
  _ = try await inTime(.seconds(10)) { deadline in
    try await FolderInUse(own: own, drawer: drawer).find().rewrite("tray.md", deadline) { tray in
      let lines = tray ?? ""
      let endsWell = lines.isEmpty || lines.utf8.last == UInt8(ascii: "\n")
      return "\(lines)\(endsWell ? "" : "\n")- \(thought)\n"
    }
  }
}
