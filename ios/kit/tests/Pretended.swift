import Foundation
import UserNotifications
@testable import FocusKit

// The parts of a phone, only pretended. One test at a time asks each of them, so nothing guards what they hold.

/// A notification centre that only keeps what it is given.
final class PretendCentre: NotificationCentre, @unchecked Sendable {
  var requests: [UNNotificationRequest] = []
  /// The titles of what has rung and can still be seen.
  var rung: [String] = []
  var categories: Set<UNNotificationCategory> = []
  /// The title of a notification that cannot be set.
  var refuses: String?
  /// What happens once, while it looks for what still waits.
  var meanwhile: @Sendable () async -> Void = {}
  var answer = Allowed.notAsked

  /// What still waits, in the order of the alphabet.
  var titles: [String] { requests.map(\.content.title).sorted() }

  func setNotificationCategories(_ categories: Set<UNNotificationCategory>) { self.categories = categories }
  func allowed() async -> Allowed { answer }
  func ask() async throws { if answer == .notAsked { answer = .yes } }

  func waiting() async -> [UNNotificationRequest] {
    let (found, happens) = (requests, meanwhile)
    meanwhile = {}
    await happens()
    return found
  }

  func add(_ request: UNNotificationRequest) async throws {
    if request.content.title == refuses { throw Failure("No.") }
    requests.removeAll { $0.identifier == request.identifier }
    requests.append(request)
  }

  func takeBack(_ names: [String]) { requests.removeAll { names.contains($0.identifier) } }
  func clearRung() { rung = [] }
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

/// A screen with a person who does as they are told, and that writes down what it was asked.
@MainActor
final class PretendScreen: Screen {
  var picks: URL?
  var picksCalendars: Set<String>?
  var sends = true
  private(set) var done: [String] = []

  func pickFolder() async -> URL? { picks }
  func pickFile() async -> URL? { picks }

  func pickCalendars(ticked: Set<String>?) async -> Set<String>? {
    done.append("ticked: \(ticked?.sorted().joined(separator: ", ") ?? "all")")
    return picksCalendars
  }

  func share(_ file: URL) async -> Bool {
    done.append("share \(file.lastPathComponent): \((try? String(contentsOf: file, encoding: .utf8)) ?? "")")
    return sends
  }

  func showTimer(_ title: String, step: String, time: ClosedRange<Date>) async {
    done.append("timer \(title), \(step), \(Int(time.upperBound.timeIntervalSince(time.lowerBound))) s")
  }

  func hideTimer() async { done.append("no timer") }
  func feel(_ touch: Touch) { done.append("feel \(touch)") }
  func openSettings() { done.append("settings") }
  func dress(_ ground: String, isDark: Bool, followsPhone: Bool) {
    done.append("dress \(ground) \(isDark ? "dark" : "light")\(followsPhone ? " as the phone" : "")")
  }
}

/// A page that only remembers the names of what it was told.
@MainActor
final class PretendPage {
  var isThere = true
  private(set) var heard: [String] = []

  func run(_ script: String) async -> Bool {
    guard isThere, let name = script.firstMatch(of: /"name":"(\w+)"/)?.1 else { return isThere }
    heard.append(String(name))
    return true
  }

  /// Lets everyone else on this thread have their turn.
  func settle() async {
    for _ in 0..<20 { await Task.yield() }
  }
}
