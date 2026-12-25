import Foundation
@preconcurrency import UserNotifications

/**
 * All that rings. What the page has planned, the end of its timer, and what Later set again have names of their own in the
 * notification centre, so that whoever sets or takes back one kind leaves the others alone.
 */
actor Pings {
  private static let planned = "planned "
  private static let timer = "timer"

  private let centre: any NotificationCentre
  private let clock: WallClock
  private let presses: Kept<[Press]>
  /// How many rings were set, so that `takeBackRing` notices one that was set while it looked.
  private var rings = 0

  init(centre: any NotificationCentre, drawer: URL, clock: WallClock) {
    self.centre = centre
    self.clock = clock
    presses = Kept(file: drawer.appending(path: "presses.json"))
    centre.setNotificationCategories([Ping.keys])
  }

  /// Takes the place of all that was planned and still waits. When one cannot be set, it is as it was before.
  func plan(_ pings: [Ping], _ deadline: Deadline) async throws {
    let new = try pings.map { try $0.request(named: Self.planned + $0.id, clock.trigger($0.day, $0.time)) }
    let old = await centre.waiting().filter { $0.identifier.hasPrefix(Self.planned) }
    try deadline.commit()
    // Room is made first, because a phone keeps 64 and drops the rest without a word.
    centre.takeBack(names(of: old, notIn: new))
    do {
      for request in new { try await centre.add(request) }
    } catch {
      centre.takeBack(names(of: new, notIn: old))
      for request in old { try? await centre.add(request) }
      throw error
    }
  }

  /// Rings at the end of a timer, in place of any timer before. Without a ping it does not ring.
  func ring(_ ping: Ping?, at end: Date, _ deadline: Deadline) async throws {
    // By the time that is left and not by the clock on the wall, which can be another one after a flight.
    let left = max(0.1, end.timeIntervalSince(clock.now()))
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: left, repeats: false)
    let request = try ping?.request(named: Self.timer, trigger, end: end)
    try deadline.commit()
    rings += 1
    if let request { try await centre.add(request) } else { centre.takeBack([Self.timer]) }
  }

  /// Takes the ring of the timer back, unless it is due within two seconds: then the timer ran out, and it rings.
  func takeBackRing(_ deadline: Deadline) async throws {
    let before = rings
    let ring = await centre.waiting().first { $0.identifier == Self.timer }
    try deadline.commit()
    guard rings == before, let end = ring?.content.userInfo["end"] as? Date, end > clock.now() + 2 else { return }
    centre.takeBack([Self.timer])
  }

  /// The presses that the page is not done with, the oldest first. A list that cannot be read is put aside, and a new one begins.
  func pressed() throws -> [Press] {
    do { return try presses.load() ?? [] } catch {
      try FileManager.default.moveItem(at: presses.file, to: presses.file.appendingPathExtension(UUID().uuidString))
      return []
    }
  }

  /// Keeps a press for the page. At Later the same ping comes again by itself, because the page may not run for a long time.
  func press(_ ping: Ping, _ key: PingKey) async {
    let moment = clock.now()
    let press = Press(ping: ping, key: key, at: WallClock.text(moment))
    try? presses.save(pressed() + [press])

    guard key == .later, let (day, time) = clock.again(after: moment) else { return }
    var again = ping
    again.day = day
    again.time = time
    if let request = try? again.request(named: name(of: press), clock.trigger(day, time)) { try? await centre.add(request) }
  }

  /// The page is done with the oldest of them, so what Later set again at those is taken back.
  func done(_ count: Int, _ deadline: Deadline) async throws {
    let all = try pressed()
    try deadline.commit()
    try presses.save(Array(all.dropFirst(count)))
    centre.takeBack(all.prefix(count).map(name(of:)))
  }

  /// What Later sets again is named after the press.
  private func name(of press: Press) -> String { "later \(press.at)" }

  private func names(of some: [UNNotificationRequest], notIn others: [UNNotificationRequest]) -> [String] {
    Set(some.map(\.identifier)).subtracting(others.map(\.identifier)).sorted()
  }
}
