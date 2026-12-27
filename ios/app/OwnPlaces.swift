import Foundation

/// The app's own folders. Its widget would find others by the same names.
extension Places {
  /// The notes, where the Files app shows them.
  static let notes = URL.documentsDirectory
  /// What the app keeps to itself.
  static let drawer = URL.applicationSupportDirectory
}
