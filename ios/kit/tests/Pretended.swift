import Foundation
import UserNotifications
@testable import FocusKit

// The parts of a phone, only pretended. One test at a time asks each of them, so nothing guards what they hold.

/// A notification centre that only keeps what it is given.
final class PretendCentre: NotificationCentre, @unchecked Sendable {
  var requests: [UNNotificationRequest] = []
  var categories: Set<UNNotificationCategory> = []
  /// The title of a notification that cannot be set.
  var refuses: String?
  var answer = Allowed.notAsked

  /// What still waits, in the order of the alphabet.
  var titles: [String] { requests.map(\.content.title).sorted() }

  func setNotificationCategories(_ categories: Set<UNNotificationCategory>) { self.categories = categories }
  func allowed() async -> Allowed { answer }
  func ask() async throws { if answer == .notAsked { answer = .yes } }
  func waiting() async -> [UNNotificationRequest] { requests }

  func add(_ request: UNNotificationRequest) async throws {
    if request.content.title == refuses { throw Failure("No.") }
    requests.removeAll { $0.identifier == request.identifier }
    requests.append(request)
  }

  func takeBack(_ names: [String]) async { requests.removeAll { names.contains($0.identifier) } }
}

/// Calendars that hold what a test puts in.
final class PretendCalendars: Calendars, @unchecked Sendable {
  var answer = Allowed.yes
  var happenings: [Happening] = []
  var askedFor: [Date] = []

  func allowed() -> Allowed { answer }
  func ask() async throws { if answer == .notAsked { answer = .yes } }

  func happenings(from start: Date, to end: Date) -> [Happening] {
    askedFor = [start, end]
    return happenings
  }
}
