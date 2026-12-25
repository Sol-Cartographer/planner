@preconcurrency import EventKit

/// The phone's calendars, as far as Focus reads them.
protocol Calendars: Sendable {
  func allowed() -> Allowed
  func ask() async throws
  func happenings(from start: Date, to end: Date) -> [Happening]
}

/// An event as a calendar has it.
struct Happening: Sendable {
  var title: String?
  var start: Date
  var end: Date?
  var isAllDay = false
  var isCancelled = false
  /// The identifier of the calendar it is in.
  var calendar = ""
}

extension EKEventStore: Calendars {
  func allowed() -> Allowed {
    switch Self.authorizationStatus(for: .event) {
    case .notDetermined: .notAsked
    case .fullAccess: .yes
    default: .no
    }
  }

  func ask() async throws { _ = try await requestFullAccessToEvents() }

  func happenings(from start: Date, to end: Date) -> [Happening] {
    events(matching: predicateForEvents(withStart: start, end: end, calendars: nil)).map { event in
      Happening(
        title: event.title, start: event.startDate, end: event.endDate, isAllDay: event.isAllDay,
        isCancelled: event.status == .canceled, calendar: event.calendar?.calendarIdentifier ?? "")
    }
  }
}

extension Outside {
  /// What stands in the chosen calendars on these days, both included. All of them count when nothing was chosen yet.
  init(in calendars: any Calendars, chosen: Set<String>?, from: String, to: String, by clock: WallClock) throws {
    guard calendars.allowed() == .yes else { throw Failure("Focus may not read the calendar.") }
    let end = clock.calendar.date(byAdding: .day, value: 1, to: try clock.start(of: to))!
    let happenings = try calendars.happenings(from: clock.start(of: from), to: end)
    try self.init(happenings.filter { chosen?.contains($0.calendar) ?? true }, from: from, to: to, by: clock)
  }

  /// Lays events on the days they are on. What goes on past midnight has a part on each.
  init(_ happenings: [Happening], from: String, to: String, by clock: WallClock) throws {
    for happening in happenings where !happening.isCancelled {
      let name = (happening.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let title = name.isEmpty ? "Busy" : name
      let start = happening.start
      let end = max(start, happening.end ?? start)
      // What ends at midnight is not on the day that begins there.
      let lastMoment = max(start, end.addingTimeInterval(-1))
      for day in try clock.days(from: max(from, clock.day(start)), to: min(to, clock.day(lastMoment))) {
        if happening.isAllDay {
          allDay.append(AllDay(day: day, title: title))
          continue
        }
        let begins = day == clock.day(start) ? clock.minute(start) : 0
        let ends = day == clock.day(end) ? clock.minute(end) : 24 * 60
        appointments.append(
          Appointment(day: day, time: clock.time(begins), title: title, minutes: ends > begins ? ends - begins : nil))
      }
    }
    appointments.sort { ($0.day, $0.time, $0.title) < ($1.day, $1.time, $1.title) }
    allDay.sort { ($0.day, $0.title) < ($1.day, $1.title) }
  }
}
