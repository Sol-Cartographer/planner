import Foundation

/// One thing that is kept from one run of the app to the next, in a small file that is always replaced in one step.
struct Kept<Value: Codable & Sendable>: Sendable {
  let file: URL

  /// Nil when nothing has been kept yet.
  func load() throws -> Value? {
    guard FileManager.default.fileExists(atPath: file.path) else { return nil }
    return try JSONDecoder().decode(Value.self, from: Data(contentsOf: file))
  }

  /// Nil forgets it.
  func save(_ value: Value?) throws {
    guard let value else {
      if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
      return
    }
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    try JSONEncoder().encode(value).write(to: file, options: .atomic)
  }
}
