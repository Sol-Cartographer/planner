import Foundation
import Testing
@testable import FocusKit

struct WidgetTests {
  private let room: Room
  private let shelf: WidgetShelf

  init() throws {
    room = try Room()
    shelf = WidgetShelf(in: room.url, clock: .berlin())
  }

  private func entry(_ day: String, _ time: String, _ title: String) -> WidgetEntry {
    WidgetEntry(day: day, time: time, label: "", title: title, step: "", ahead: "")
  }

  /// When each title begins to show; null is only the name.
  private func shown(from now: String) -> [String] {
    let clock = WallClock.berlin()
    return shelf.timeline(from: berlin(now)).map { moment in
      "\(clock.day(moment.date)) \(clock.time(clock.minute(moment.date))) \(moment.entry?.title ?? "null")"
    }
  }

  @Test func `an entry shows from its day and time until the next one`() throws {
    let two = entry("2099-01-05", "14:00", "Two"), three = entry("2099-01-06", "00:00", "Three")
    try shelf.put([entry("2099-01-05", "09:00", "One"), two, three])
    #expect(shown(from: "2099-01-05 13:59:00") == ["2099-01-05 13:59 One", "2099-01-05 14:00 Two", "2099-01-06 00:00 Three"])
    #expect(shown(from: "2099-01-05 14:00:00") == ["2099-01-05 14:00 Two", "2099-01-06 00:00 Three"])
  }

  @Test func `the last entry stays`() throws {
    try shelf.put([entry("2099-01-05", "09:00", "One")])
    #expect(shown(from: "2099-02-20 08:00:00") == ["2099-02-20 08:00 One"])
  }

  @Test func `without an entry only the name shows`() throws {
    #expect(shown(from: "2099-01-05 09:00:00") == ["2099-01-05 09:00 null"])
    try shelf.put([])
    #expect(shown(from: "2099-01-05 09:00:00") == ["2099-01-05 09:00 null"])
  }

  @Test func `the widget finds what the app has put there`() throws {
    try shelf.put([entry("2020-01-05", "09:00", "One")])
    #expect(WidgetShelf(in: room.url).timeline(from: Date()).map(\.entry?.title) == ["One"])
  }
}
