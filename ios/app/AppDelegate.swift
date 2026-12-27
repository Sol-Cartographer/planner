import AppIntents
import FocusKit
import UIKit

/**
 * Makes the one `Phone` of the app, and the screen it shows things on. iOS also starts the app without showing it: for a key of
 * a ping, and for a thought caught by voice.
 */
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
  let screen = PageScreen()
  private(set) lazy var phone = Phone(notes: Places.notes, drawer: Places.drawer, shared: Places.shared, screen: screen)

  func application(
    _ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // A constant, because `add` may look it up on any thread, and a property of this object can be read on the main one only.
    let phone = phone
    UNUserNotificationCenter.current().delegate = phone.pingDelegate
    // `OpenCapture` asks for it by its type.
    AppDependencyManager.shared.add(dependency: phone)
    return true
  }
}
