import Foundation
import Testing
@testable import FocusKit

struct CalendarTests {
  /// What the page gets for one event, as `day time title minutes`, on the days from 5 to 7 January 2099.
  private func laid(_ happenings: Happening...) throws -> [String] {
    let outside = try Outside(happenings, from: "2099-01-05", to: "2099-01-07", by: .berlin())
    return outside.appointments.map { "\($0.day) \($0.time) \($0.title) \($0.minutes.map(String.init) ?? "null")" }
      + outside.allDay.map { "\($0.day) all day \($0.title)" }
  }

  private func event(_ title: String?, _ start: String, _ end: String?) -> Happening {
    Happening(title: title, start: berlin(start), end: end.map(berlin))
  }

  @Test func `an event stands on its day, with how long it lasts`() throws {
    #expect(try laid(event("Dentist", "2099-01-05 15:00:00", "2099-01-05 15:45:00")) == ["2099-01-05 15:00 Dentist 45"])
  }

  @Test func `an event over midnight has a part on each day`() throws {
    #expect(try laid(event("Night train", "2099-01-05 22:30:00", "2099-01-07 06:15:00")) == [
      "2099-01-05 22:30 Night train 90", "2099-01-06 00:00 Night train 1440", "2099-01-07 00:00 Night train 375",
    ])
  }

  @Test func `an event that ends at midnight is not on the day that begins there`() throws {
    #expect(try laid(event("Party", "2099-01-05 20:00:00", "2099-01-06 00:00:00")) == ["2099-01-05 20:00 Party 240"])
  }

  @Test func `only the parts on the days that were asked for count`() throws {
    #expect(try laid(event("Trip", "2099-01-04 12:00:00", "2099-01-05 10:00:00")) == ["2099-01-05 00:00 Trip 600"])
    #expect(try laid(event("Trip", "2099-01-07 23:00:00", "2099-01-09 10:00:00")) == ["2099-01-07 23:00 Trip 60"])
  }

  @Test(arguments: ["2099-01-06 23:59:59", "2099-01-07 00:00:00"])
  func `an event of whole days stands under all day on each, however its end is written`(end: String) throws {
    var fair = event("Fair", "2099-01-05 00:00:00", end)
    fair.isAllDay = true
    #expect(try laid(fair) == ["2099-01-05 all day Fair", "2099-01-06 all day Fair"])
  }

  @Test(arguments: [nil, "2099-01-05 15:00:00"])
  func `an event without an end has null for its minutes`(end: String?) throws {
    #expect(try laid(event("Call", "2099-01-05 15:00:00", end)) == ["2099-01-05 15:00 Call null"])
  }

  @Test(arguments: [nil, "", " \n"])
  func `an event without a title is called Busy`(title: String?) throws {
    #expect(try laid(event(title, "2099-01-05 15:00:00", "2099-01-05 16:00:00")) == ["2099-01-05 15:00 Busy 60"])
  }

  @Test func `a cancelled event is left out`() throws {
    var lesson = event("Lesson", "2099-01-05 15:00:00", "2099-01-05 16:00:00")
    lesson.isCancelled = true
    #expect(try laid(lesson) == [])
  }

  @Test func `the minutes are those of the clock on the wall, also in the night the clocks change`() throws {
    let night = event("Shift", "2099-03-29 01:00:00", "2099-03-29 04:00:00")
    #expect(try Outside([night], from: "2099-03-29", to: "2099-03-29", by: .berlin()).appointments.first?.minutes == 180)
  }

  @Test(arguments: [
    (nil, ["Call", "Party"]), (["work"], ["Call"]), (["work", "gone"], ["Call"]), (["gone"], []),
  ] as [(Set<String>?, [String])])
  func `only the chosen calendars count, and all until any are chosen`(chosen: Set<String>?, titles: [String]) throws {
    let calendars = PretendCalendars()
    calendars.happenings = [("Call", "work"), ("Party", "family")].map { title, calendar in
      Happening(title: title, start: berlin("2099-01-05 15:00:00"), calendar: calendar)
    }
    let outside = try Outside(in: calendars, chosen: chosen, from: "2099-01-05", to: "2099-01-05", by: .berlin())
    #expect(outside.appointments.map(\.title) == titles)
  }

  @Test func `the days are asked for as a whole, the last one included`() throws {
    let calendars = PretendCalendars()
    _ = try Outside(in: calendars, chosen: nil, from: "2099-01-05", to: "2099-01-07", by: .berlin())
    #expect(calendars.askedFor == [berlin("2099-01-05 00:00:00"), berlin("2099-01-08 00:00:00")])
  }

  @Test(arguments: [Allowed.no, .notAsked])
  func `a calendar that may not be read is an error, and not empty`(answer: Allowed) {
    let calendars = PretendCalendars()
    calendars.answer = answer
    #expect(throws: Failure.self) {
      try Outside(in: calendars, chosen: nil, from: "2099-01-05", to: "2099-01-07", by: .berlin())
    }
  }
}
