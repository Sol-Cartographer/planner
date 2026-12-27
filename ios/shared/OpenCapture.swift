import AppIntents
import FocusKit

/**
 * Opens Focus where a thought is caught, for the key in the Control Center. Such a key cannot open `Address.capture` by itself,
 * because Apple's `OpenURLIntent` is for the addresses of websites. So it has an `OpenIntent`, for which iOS opens the app and
 * runs this there. The widget only names it.
 */
struct OpenCapture: OpenIntent {
  static let title: LocalizedStringResource = "Catch a thought"
  /// The Shortcuts app has `CatchThought`, which does it without opening anything.
  static let isDiscoverable = false

  @Parameter(title: "Screen", default: .capture)
  var target: ScreenToOpen

  @Dependency private var phone: Phone

  @MainActor
  func perform() async throws -> some IntentResult {
    phone.wasOpened(by: Address.capture)
    return .result()
  }
}

/// An `OpenIntent` has to name what it opens, from a list with words for each. There is only this one.
enum ScreenToOpen: String, AppEnum {
  case capture

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Screen"
  static let caseDisplayRepresentations: [ScreenToOpen: DisplayRepresentation] = [.capture: "Catch a thought"]
}
