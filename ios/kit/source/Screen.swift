import Foundation

/// What only the app itself can do, because it takes UIKit or ActivityKit.
@MainActor
public protocol Screen: AnyObject, Sendable {
  /// Nil when the person changed their mind, here, with a file and with the calendars. The file is a copy that the app may read.
  func pickFolder() async -> URL?
  func pickFile() async -> URL?
  /// Apple's own list, `EKCalendarChooser`, with these ticked, or all of them when it is nil. Each is a `calendarIdentifier`.
  func pickCalendars(ticked: Set<String>?) async -> Set<String>?
  /// Answers once the share sheet has gone: whether the file went anywhere.
  func share(_ file: URL) async -> Bool

  /// On the Lock Screen, in place of any timer there. Once `time` is over it says “Time is up” by itself: the app may be closed.
  func showTimer(_ title: String, step: String, time: ClosedRange<Date>) async
  func hideTimer() async

  func feel(_ touch: Touch)
  func openSettings()
  /// The colour behind the page is written `#RRGGBB`. A look that follows the phone is light or dark as the phone is.
  func dress(_ ground: String, isDark: Bool, followsPhone: Bool)
}

public enum Touch: String, Decodable, Sendable { case tick, win }
