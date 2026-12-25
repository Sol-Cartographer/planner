import AppIntents
import FocusKit

/**
 * Opens Focus where a thought is caught, for the key in the Control Center. Such a key cannot open `Address.capture` by itself,
 * because Apple's `OpenURLIntent` is for the addresses of websites. So iOS opens the app and runs this there. The widget only
 * names it.
 */
struct OpenCapture: AppIntent {
  static let title: LocalizedStringResource = "Catch a thought"
  static let openAppWhenRun = true
  /// The Shortcuts app has `CatchThought`, which does it without opening anything.
  static let isDiscoverable = false

  @Dependency private var phone: Phone

  @MainActor
  func perform() async throws -> some IntentResult {
    phone.wasOpened(by: Address.capture)
    return .result()
  }
}
