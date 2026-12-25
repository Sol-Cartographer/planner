import Foundation

/// How a note looks from outside. It looks different once somebody has changed it, or iCloud has brought it down.
struct Stamp: Equatable, Sendable {
  let changedAt: Date?
  let size: Int?
  /// False while iCloud has the note, and this phone only its name.
  let isDown: Bool

  /// Nil when there is nothing at this place.
  init?(of note: URL) {
    let keys: Set<URLResourceKey> = [.contentModificationDateKey, .fileSizeKey, .ubiquitousItemDownloadingStatusKey]
    var note = note
    // An address remembers what it was asked about its file, and the file may be another one by now.
    note.removeAllCachedResourceValues()
    // Some versions of iOS leave a hidden stand-in for a note that is not down: `.Call mum.md.icloud` for `Call mum.md`.
    let standIn = note.deletingLastPathComponent().appending(path: ".\(note.lastPathComponent).icloud")
    let itself = try? note.resourceValues(forKeys: keys)
    guard let values = try? itself ?? standIn.resourceValues(forKeys: keys) else { return nil }
    changedAt = values.contentModificationDate
    size = values.fileSize
    isDown = itself != nil && values.ubiquitousItemDownloadingStatus != .notDownloaded
  }
}

/// The notes under a folder, at any depth, by their paths from there. None when there is no such folder.
func notes(under folder: URL) throws -> Set<String> {
  let files = FileManager.default
  let place = folder.path
  guard files.fileExists(atPath: place) else { return [] }
  // This fails when any folder in it cannot be looked through, and so it should: a note missing here would pass for gone.
  let inside = try files.subpathsOfDirectory(atPath: place).filter { path in
    var isFolder: ObjCBool = false
    return files.fileExists(atPath: "\(place)/\(path)", isDirectory: &isFolder) && !isFolder.boolValue
  }
  // As a set, because a note and its stand-in may be there together for a moment.
  return Set(inside.compactMap(notePath))
}

/// The path of the note that a file is, or stands in for. Nil for any other file, and nothing hidden is a note.
private func notePath(_ file: String) -> String? {
  let isStandIn = file.hasSuffix(".icloud")
  let path = isStandIn ? file.replacing(/(^|\/)\.([^\/]+)\.icloud$/) { "\($0.1)\($0.2)" } : file
  guard path.hasSuffix(".md"), !"/\(path)".contains("/.") else { return nil }
  // The disk gives “é” back as two signs, and the page, which wrote it as one, would not know its own note again.
  return path.precomposedStringWithCanonicalMapping
}
