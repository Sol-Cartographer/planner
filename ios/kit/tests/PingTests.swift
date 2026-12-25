import Foundation
import Testing
import UserNotifications
@testable import FocusKit

struct PingTests {
  private let room: Room
  private let centre = PretendCentre()
  private let pings: Pings
  private let clock = WallClock.berlin("2099-01-05 14:31:20")
  private let ping = Ping(
    id: "a", day: "2099-01-05", time: "15:00", title: "Planned for now: Paint", body: "Open the tin", taskId: "Paint")
  private let dentist = Ping(id: "b", day: "2099-01-05", time: "16:00", title: "Dentist", body: "", taskId: nil)

  init() throws {
    room = try Room()
    pings = Pings(centre: centre, drawer: room.url, clock: clock)
  }

  private func plan(_ pings: Ping...) async throws {
    try await self.pings.plan(pings, Deadline())
  }

  private func ring(until end: String, _ words: String = "Time is up") async throws {
    let ring = Ping(id: "timer", day: "", time: "", title: words, body: "", taskId: nil)
    try await pings.ring(ring, at: berlin(end), Deadline())
  }

  // What is set

  @Test func `a ping shows its words, and sounds`() async throws {
    try await plan(ping)
    let content = try #require(centre.requests.first?.content)
    #expect([content.title, content.body] == ["Planned for now: Paint", "Open the tin"])
    #expect(content.sound == .default)
  }

  @Test(arguments: [("2099-01-05", "15:00", "2099-01-05 15:00:00"), ("2099-03-29", "02:30", "2099-03-29 03:00:00")])
  func `a ping rings at its time, or at the next minute there is`(day: String, time: String, moment: String) async throws {
    var ping = ping
    ping.day = day
    ping.time = time
    try await plan(ping)
    let trigger = try #require(centre.requests.first?.trigger as? UNCalendarNotificationTrigger)
    #expect(trigger.nextTriggerDate() == berlin(moment))
  }

  @Test func `a ping goes by the clock on the wall also after a flight`() async throws {
    land(in: "Europe/Berlin")
    defer { land(in: nil) }
    try await Pings(centre: centre, drawer: room.url, clock: WallClock()).plan([ping], Deadline())
    // The phone keeps it in a file until it is due.
    let kept = try NSKeyedArchiver.archivedData(withRootObject: #require(centre.requests.first), requiringSecureCoding: true)
    land(in: "Asia/Tokyo")
    let request = try NSKeyedUnarchiver.unarchivedObject(ofClass: UNNotificationRequest.self, from: kept)
    // 15:00 in Tokyo.
    #expect((request?.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() == berlin("2099-01-05 07:00:00"))
  }

  /// Takes this program to another time zone, or home again.
  private func land(in zone: String?) {
    if let zone { setenv("TZ", zone, 1) } else { unsetenv("TZ") }
    NSTimeZone.resetSystemTimeZone()
  }

  @Test func `a ping keeps its day on a phone that is set to another calendar`() async throws {
    try await plan(ping)
    let trigger = try #require(centre.requests.first?.trigger as? UNCalendarNotificationTrigger)
    #expect(trigger.dateComponents.calendar?.identifier == .gregorian)
  }

  @Test func `a ping for a task has the keys Start, Later and Not today`() async throws {
    try await plan(ping)
    let keys = try #require(centre.categories.first { $0.identifier == centre.requests.first?.content.categoryIdentifier })
    #expect(keys.actions.map(\.title) == ["Start", "Later", "Not today"])
  }

  @Test func `only Start brings the app to the front`() {
    #expect(Ping.keys.actions.filter { $0.options.contains(.foreground) }.map(\.title) == ["Start"])
  }

  @Test func `a ping for anything else has no keys`() async throws {
    try await plan(dentist)
    #expect(centre.requests.first?.content.categoryIdentifier == "")
  }

  @Test func `the id names the notification, so of two with the same id there is one`() async throws {
    try await plan(ping, ping)
    #expect(centre.requests.count == 1)
  }

  // What takes the place of what

  @Test func `a new plan takes the place of the one before`() async throws {
    try await plan(ping)
    try await plan(dentist)
    #expect(centre.titles == ["Dentist"])
  }

  @Test func `a new plan leaves the ring of the timer and what Later set again`() async throws {
    try await ring(until: "2099-01-05 14:50:00")
    await pings.press(ping, .later)
    try await plan()
    #expect(centre.titles == ["Planned for now: Paint", "Time is up"])
  }

  @Test func `a plan that cannot be set leaves the one before`() async throws {
    try await plan(ping)
    centre.refuses = "Dentist"
    let tea = Ping(id: "c", day: "2099-01-05", time: "15:30", title: "Tea", body: "", taskId: nil)
    await #expect(throws: (any Error).self) { try await plan(tea, dentist) }
    #expect(centre.titles == ["Planned for now: Paint"])
  }

  // The timer

  @Test func `a timer rings at the moment it ends, whatever the day and time of its ping`() async throws {
    try await ring(until: "2099-01-05 14:56:20")
    let trigger = try #require(centre.requests.first?.trigger as? UNTimeIntervalNotificationTrigger)
    #expect(trigger.timeInterval == 25 * 60)
  }

  @Test func `a timer rings in place of any timer before`() async throws {
    try await ring(until: "2099-01-05 14:50:00", "First")
    try await ring(until: "2099-01-05 14:55:00", "Second")
    #expect(centre.titles == ["Second"])
  }

  @Test func `a timer without words does not ring, nor does the one before it`() async throws {
    try await ring(until: "2099-01-05 14:50:00")
    try await pings.ring(nil, at: berlin("2099-01-05 14:55:00"), Deadline())
    #expect(centre.titles == [])
  }

  @Test(arguments: [("14:50:00", true), ("14:31:23", true), ("14:31:22", false), ("14:31:20", false)])
  func `a timer that is taken away rings only if it is due within two seconds`(end: String, isTakenBack: Bool) async throws {
    try await ring(until: "2099-01-05 \(end)")
    try await pings.takeBackRing(Deadline())
    #expect(centre.titles.isEmpty == isTakenBack)
  }

  @Test func `a ring that is set while the one before is being taken back stays`() async throws {
    try await ring(until: "2099-01-05 14:50:00", "First")
    centre.meanwhile = { try? await ring(until: "2099-01-05 14:55:00", "Second") }
    try await pings.takeBackRing(Deadline())
    #expect(centre.titles == ["Second"])
  }

  // Presses

  @Test func `the presses are kept, the oldest first, also when the app ends`() async throws {
    await pings.press(ping, .open)
    await pings.press(ping, .notToday)
    let afterwards = try await Pings(centre: centre, drawer: room.url, clock: clock).pressed()
    #expect(afterwards == [PingKey.open, .notToday].map { Press(ping: ping, key: $0, at: "2099-01-05T13:31:20.000Z") })
  }

  @Test func `a list of presses that cannot be read is put aside, and not written over`() async throws {
    try room.write("presses.json", "no list")
    await pings.press(ping, .open)
    #expect(try await pings.pressed().map(\.key) == [.open])
    #expect(try FileManager.default.contentsOfDirectory(atPath: room.url.path).compactMap(room.text).contains("no list"))
  }

  @Test func `the page forgets as many of the oldest as it is done with`() async throws {
    for key in [PingKey.open, .notToday, .start] { await pings.press(ping, key) }
    try await pings.done(2, Deadline())
    #expect(try await pings.pressed().map(\.key) == [.start])
  }

  @Test func `Later sets the same ping again, with its new day and time in it`() async throws {
    await pings.press(ping, .later)
    let request = try #require(centre.requests.first)
    #expect((request.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() == berlin("2099-01-05 15:35:00"))
    var again = ping
    again.time = "15:35"
    #expect(Ping(in: request.content) == again)
  }

  @Test(arguments: [PingKey.open, .start, .notToday])
  func `no other key sets it again`(key: PingKey) async {
    await pings.press(ping, key)
    #expect(centre.requests.isEmpty)
  }

  @Test func `what Later set again is taken back once the page is done with that press`() async throws {
    await pings.press(ping, .later)
    try await pings.done(1, Deadline())
    #expect(centre.requests.isEmpty)
  }

  @Test(arguments: [
    (UNNotificationDefaultActionIdentifier, PingKey.open), ("start", .start), ("later", .later), ("notToday", .notToday),
    (UNNotificationDismissActionIdentifier, nil),
  ])
  func `a tap on the ping itself opens, and wiping it away is no press`(action: String, key: PingKey?) {
    #expect(PingKey(action: action) == key)
  }
}
