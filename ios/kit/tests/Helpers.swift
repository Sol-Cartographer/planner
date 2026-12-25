import Foundation
@testable import FocusKit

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
