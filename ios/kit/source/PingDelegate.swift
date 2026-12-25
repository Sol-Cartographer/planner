import Foundation
@preconcurrency import UserNotifications

/// Hears from the phone when a ping comes, and when it is pressed.
public final class PingDelegate: NSObject, UNUserNotificationCenterDelegate, Sendable {
  let pressed: @Sendable (Ping, PingKey) async -> Void

  init(pressed: @escaping @Sendable (Ping, PingKey) async -> Void) {
    self.pressed = pressed
  }

  /// With the app on the screen the phone would otherwise keep quiet about it.
  public func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .list, .sound])
  }

  /// The phone lets the app sleep again once it is told that the press is handled, so by then it is on the disk.
  public func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let ping = Ping(in: response.notification.request.content)
    let key = PingKey(action: response.actionIdentifier)
    // The phone wants to hear of it on the main thread, and that is the only one that calls it.
    nonisolated(unsafe) let isHandled = completionHandler
    Task { @MainActor in
      if let ping, let key { await pressed(ping, key) }
      isHandled()
    }
  }
}
