import Foundation

/// The folders that things are kept in. The first two are the app's alone: what its widget has by the same names is others.
enum Places {
  /// The notes, where the Files app shows them.
  static let notes = URL.documentsDirectory
  /// What the app keeps to itself.
  static let drawer = URL.applicationSupportDirectory
  /// What both of them may open. The group has its name in `names.xcconfig`, and the Info.plist of either hands it on.
  static let shared: URL = {
    let group = Bundle.main.object(forInfoDictionaryKey: "FocusGroup") as! String
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)!
  }()
}
