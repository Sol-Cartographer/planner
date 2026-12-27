import FocusKit
import UIKit

/// Shows the page, and tells the phone when the app leaves the screen, when it is back, and which address opened it.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private let app = UIApplication.shared.delegate as! AppDelegate

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "page")!
    app.screen.show(app.phone.open(index))
    window = UIWindow(windowScene: scene as! UIWindowScene)
    window?.rootViewController = app.screen
    window?.makeKeyAndVisible()
    self.scene(scene, openURLContexts: options.urlContexts)
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    for context in contexts { app.phone.wasOpened(by: context.url) }
  }

  func sceneWillEnterForeground(_ scene: UIScene) {
    Task { await app.phone.cameBack() }
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    let saving = BackgroundTask()
    Task {
      await app.phone.left()
      saving.end()
    }
  }
}

/// iOS puts an app to sleep as soon as it has left the screen, unless it says that it is not done yet.
@MainActor
private final class BackgroundTask {
  private var name = UIBackgroundTaskIdentifier.invalid

  init() { name = UIApplication.shared.beginBackgroundTask { self.end() } }

  /// iOS calls this when the time is up, and the page may be done with saving after that. Only the first of the two counts.
  func end() {
    if name == .invalid { return }
    UIApplication.shared.endBackgroundTask(name)
    name = .invalid
  }
}
