import Foundation

/// The addresses that open the app. What the page does at each is said in `src/app/phone.ts`.
enum Address {
  static let app = URL(string: "focus://open")!
  static let capture = URL(string: "focus://open?screen=capture")!
}
