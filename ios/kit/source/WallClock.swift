import Foundation

/**
 * The phone's own clock, in the words of the agreement: a day is `YYYY-MM-DD`, a time `HH:MM` or `HH:MM:SS`, a moment an ISO
 * time. A phone may be set to another calendar, in which this is the year 2569, so all of it is reckoned in this one.
 */
struct WallClock: Sendable {
  private static let iso = Date.ISO8601FormatStyle(includingFractionalSeconds: true)

  let calendar: Calendar
  let now: @Sendable () -> Date

  init(zone: TimeZone = .autoupdatingCurrent, now: @escaping @Sendable () -> Date = { Date() }) {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = zone
    self.calendar = calendar
    self.now = now
  }

  static func text(_ moment: Date) -> String { moment.formatted(iso) }
  static func moment(_ text: String) throws -> Date { try Date(text, strategy: iso) }

  func day(_ moment: Date) -> String {
    let parts = calendar.dateComponents([.year, .month, .day], from: moment)
    return String(format: "%04d-%02d-%02d", parts.year!, parts.month!, parts.day!)
  }

  func minute(_ moment: Date) -> Int {
    calendar.component(.hour, from: moment) * 60 + calendar.component(.minute, from: moment)
  }

  func time(_ minute: Int) -> String { String(format: "%02d:%02d", minute / 60, minute % 60) }

  /// When a day begins: at midnight, or a little later where the clocks skip that.
  func start(of day: String) throws -> Date {
    let numbers = day.split(separator: "-").compactMap { Int($0) }
    guard numbers.count == 3,
      // By way of noon, which is there on every day.
      let noon = calendar.date(from: DateComponents(year: numbers[0], month: numbers[1], day: numbers[2], hour: 12))
    else { throw Failure("“\(day)” is not a day.") }
    return calendar.startOfDay(for: noon)
  }

  /// When it is this time that day. A time that the clocks skip counts as the next minute there is.
  func moment(_ day: String, _ time: String) throws -> Date {
    let numbers = time.split(separator: ":").compactMap { Int($0) } + [0]
    guard numbers.count > 2 else { throw Failure("“\(time)” is not a time.") }
    let wanted = DateComponents(hour: numbers[0], minute: numbers[1], second: numbers[2])
    let justBefore = try start(of: day).addingTimeInterval(-1)
    guard let moment = calendar.nextDate(after: justBefore, matching: wanted, matchingPolicy: .nextTime) else {
      throw Failure("“\(time)” is not a time.")
    }
    return moment
  }

  /// The days from one to another, both included.
  func days(from first: String, to last: String) throws -> [String] {
    var days: [String] = []
    var moment = try start(of: first)
    while day(moment) <= last {
      days.append(day(moment))
      moment = calendar.date(byAdding: .day, value: 1, to: moment)!
    }
    return days
  }

  /// When a ping comes again after Later, and nil when that would be tomorrow. `againAt` in `src/core/pings.ts` reckons the same.
  func again(after press: Date) -> (day: String, time: String)? {
    let anHourOn = minute(press) + 60
    let onTheMark = (anHourOn + 4) / 5 * 5
    return onTheMark < 24 * 60 ? (day(press), time(onTheMark)) : nil
  }
}
