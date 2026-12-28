import Foundation

/// The folders that things are kept in. Those of the app alone are in `OwnPlaces.swift`.
enum Places {
  /**
   * What the app and its widget share. The group has its name in `names.xcconfig`, and the Info.plist of either hands it on. Where
   * the signature is without the group, each has a folder of its own here: the app works all the same, and the widget finds nothing.
   */
  static let shared: URL = {
    let group = Bundle.main.object(forInfoDictionaryKey: "FocusGroup") as! String
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) ?? .libraryDirectory
  }()
}
