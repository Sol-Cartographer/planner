import SwiftUI

/// What the page wears. The app keeps it here, so that its widget and the timer on the Lock Screen wear the same.
struct Dress: Codable, Equatable {
  /// `#RRGGBB`; nil until the page has said so for the first time.
  var hex: String?
  var isDark = true

  private static let file = Places.shared.appending(path: "dress.json")

  static var kept: Dress { (try? JSONDecoder().decode(Dress.self, from: Data(contentsOf: file))) ?? Dress() }

  func keep() { try? JSONEncoder().encode(self).write(to: Self.file, options: .atomic) }

  /// The colour behind everything, at first the one of the launch screen.
  var ground: Color {
    guard let hex, let colour = Int(hex.dropFirst(), radix: 16) else { return Color("Ground") }
    let parts = [16, 8, 0].map { Double(colour >> $0 & 0xFF) / 255 }
    return Color(red: parts[0], green: parts[1], blue: parts[2])
  }

  /// The words on it. Every theme of the page leaves white or black at 7:1 (`CONTRAST_RULES` in `src/ui/themes.ts`).
  var ink: Color { isDark ? .white : .black }
}
