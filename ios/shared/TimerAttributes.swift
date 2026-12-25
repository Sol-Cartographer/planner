import ActivityKit
import Foundation

/// A timer, as the app hands it to the Lock Screen. Nothing about it changes while it runs.
struct TimerAttributes: ActivityAttributes, Equatable {
  struct ContentState: Codable, Hashable {}

  let title: String
  let step: String
  let time: ClosedRange<Date>
}
