import Foundation
import Testing
@testable import FocusKit

struct WallClockTests {
  private let clock = WallClock.berlin()

  @Test func `a moment is an ISO time, as the page writes and reads it`() throws {
    let text = "2099-01-05T08:00:00.250Z"
    #expect(WallClock.text(try WallClock.moment(text)) == text)
  }

  @Test func `a day and a time are what the clock on the wall says`() {
    let lateInTheEvening = berlin("2099-01-05 23:59:59")
    #expect(clock.day(lateInTheEvening) == "2099-01-05")
    #expect(clock.time(clock.minute(lateInTheEvening)) == "23:59")
  }

  @Test(arguments: [
    ("2099-01-05", "09:30", "2099-01-05 09:30:00"),
    ("2099-01-05", "14:05:09", "2099-01-05 14:05:09"),
    ("2099-01-05", "00:00", "2099-01-05 00:00:00"),
    // The clocks skip from 02:00 to 03:00 that night.
    ("2099-03-29", "01:59", "2099-03-29 01:59:00"),
    ("2099-03-29", "02:30", "2099-03-29 03:00:00"),
  ])
  func `a time that the clocks skip is the next minute there is`(day: String, time: String, moment: String) throws {
    #expect(try clock.moment(day, time) == berlin(moment))
  }

  @Test func `the clock is the phone's own, wherever it is taken`() {
    #expect(WallClock().calendar.timeZone == .autoupdatingCurrent)
  }

  @Test func `a day may begin later than midnight`() throws {
    let santiago = WallClock(zone: TimeZone(identifier: "America/Santiago")!)
    let moment = try santiago.moment("2027-09-05", "00:30")
    #expect(santiago.day(moment) == "2027-09-05")
    #expect(santiago.time(santiago.minute(moment)) == "01:00")
  }

  @Test(arguments: [
    ("14:31", "15:35"), ("14:30", "15:30"), ("14:35", "15:35"), ("00:00", "01:00"),
    ("22:55", "23:55"), ("22:56", nil), ("23:30", nil),
  ])
  func `Later is an hour on, up to the next five-minute mark, and never tomorrow`(pressed: String, again: String?) {
    let result = clock.again(after: berlin("2099-01-05 \(pressed):59"))
    #expect(result?.time == again)
    #expect(result?.day == again.map { _ in "2099-01-05" })
  }
}
