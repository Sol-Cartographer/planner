import Foundation
@preconcurrency import UserNotifications

/// The phone's notification centre, as far as Focus uses it.
protocol NotificationCentre: Sendable {
  func setNotificationCategories(_ categories: Set<UNNotificationCategory>)
  func allowed() async -> Allowed
  func ask() async throws
  func waiting() async -> [UNNotificationRequest]
  func add(_ request: UNNotificationRequest) async throws
  /// Not `async`, so that nothing else happens between the last look at what waits and this.
  func takeBack(_ names: [String])
  /// Takes away all that has rung and can still be seen.
  func clearRung()
}

extension UNUserNotificationCenter: NotificationCentre {
  func allowed() async -> Allowed {
    switch await notificationSettings().authorizationStatus {
    case .notDetermined: .notAsked
    case .denied: .no
    default: .yes
    }
  }

  func ask() async throws { _ = try await requestAuthorization(options: [.alert, .sound]) }
  func waiting() async -> [UNNotificationRequest] { await pendingNotificationRequests() }
  func takeBack(_ names: [String]) { removePendingNotificationRequests(withIdentifiers: names) }
  func clearRung() { removeAllDeliveredNotifications() }
}

extension WallClock {
  /// Rings when the clock on the wall says so, also after a flight.
  func trigger(_ day: String, _ time: String) throws -> UNNotificationTrigger {
    // The calendar goes along, or a phone that is set to another one would look for this year in that.
    let parts = calendar.dateComponents(
      [.calendar, .year, .month, .day, .hour, .minute, .second], from: try moment(day, time))
    return UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
  }
}

extension Ping {
  /// The keys of a ping for a task. Start brings the app to the front, the other two do not.
  static let keys = UNNotificationCategory(
    identifier: "task",
    actions: [
      UNNotificationAction(identifier: PingKey.start.rawValue, title: "Start", options: .foreground),
      UNNotificationAction(identifier: PingKey.later.rawValue, title: "Later"),
      UNNotificationAction(identifier: PingKey.notToday.rawValue, title: "Not today"),
    ],
    intentIdentifiers: [])

  func request(named name: String, _ trigger: UNNotificationTrigger, end: Date? = nil) throws -> UNNotificationRequest {
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    if taskId != nil { content.categoryIdentifier = Self.keys.identifier }
    // The whole ping goes along, because the app may have ended long before it is pressed.
    content.userInfo["ping"] = try JSONEncoder().encode(self)
    content.userInfo["end"] = end
    return UNNotificationRequest(identifier: name, content: content, trigger: trigger)
  }

  init?(in content: UNNotificationContent) {
    guard let data = content.userInfo["ping"] as? Data, let ping = try? JSONDecoder().decode(Ping.self, from: data) else {
      return nil
    }
    self = ping
  }
}

extension PingKey {
  /// Nil when a ping was only wiped away.
  init?(action: String) {
    if action == UNNotificationDefaultActionIdentifier { self = .open } else { self.init(rawValue: action) }
  }
}
