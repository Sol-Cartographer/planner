import Foundation
@testable import FocusKit

/// A folder for one test, which goes with it.
final class Room: Sendable {
  let url: URL

  init() throws {
    url = FileManager.default.temporaryDirectory.appending(path: "focuskit-\(UUID().uuidString)", directoryHint: .isDirectory)
    try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
  }

  deinit { try? FileManager.default.removeItem(at: url) }

  func at(_ path: String) -> URL { url.appending(path: path) }
  /// All that is in a file, a byte-order mark too.
  func text(_ path: String) -> String? { (try? Data(contentsOf: at(path))).map { String(decoding: $0, as: UTF8.self) } }
  func remove(_ path: String) throws { try FileManager.default.removeItem(at: at(path)) }

  /// Writes a file as anyone else would, not Focus.
  func write(_ path: String, _ text: String = "text") throws {
    try FileManager.default.createDirectory(at: at(path).deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(text.utf8).write(to: at(path))
  }
}

extension Bridge {
  /// What the page gets for a call, as JSON with the keys in the order of the alphabet.
  func ask(_ name: String, _ input: Any = NSNull()) async throws -> String {
    let answer = try await receive(["name": name, "input": input]).value
    let json = try JSONSerialization.jsonObject(with: answer, options: .fragmentsAllowed)
    let options: JSONSerialization.WritingOptions = [.fragmentsAllowed, .sortedKeys, .withoutEscapingSlashes]
    return String(decoding: try JSONSerialization.data(withJSONObject: json, options: options), as: UTF8.self)
  }
}

extension AsyncStream where Element: Sendable {
  /// What comes next, waiting for it.
  func next() async -> Element? { await first { _ in true } }
}

extension Notes {
  /// The notes in a room, as the app has them in its own folder.
  init(in room: Room, watch: Watch? = nil) {
    self.init(root: room.url, trash: "Trash", watch: watch)
  }
}

/// A moment by the clock on a wall in Berlin: `2099-01-05 09:00:00`.
func berlin(_ text: String) -> Date {
  let reader = DateFormatter()
  reader.locale = Locale(identifier: "en_US_POSIX")
  reader.timeZone = TimeZone(identifier: "Europe/Berlin")
  reader.dateFormat = "yyyy-MM-dd HH:mm:ss"
  return reader.date(from: text)!
}

extension WallClock {
  /// Berlin, where the clocks skip from 02:00 to 03:00 on 29 March 2099.
  static func berlin(_ now: String = "2099-01-05 09:00:00") -> WallClock {
    let moment = FocusKitTests.berlin(now)
    return WallClock(zone: TimeZone(identifier: "Europe/Berlin")!, now: { moment })
  }
}
