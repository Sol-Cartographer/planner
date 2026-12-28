import Foundation
import Testing
@testable import FocusKit

/// The whole of the phone's side, asked as the page asks it.
@MainActor
struct PhoneTests {
  private let room: Room
  private let screen = PretendScreen()
  private let centre = PretendCentre()
  private let calendars = PretendCalendars()
  private let page = PretendPage()
  private let phone: Phone

  init() throws {
    room = try Room()
    try room.write("own/tasks/Mine.md", "mine")
    try room.write("Vault/tasks/Theirs.md", "theirs")
    phone = Phone(
      notes: room.at("own"), drawer: room.at("drawer"), shared: room.at("shared"), screen: screen, centre: centre,
      calendars: calendars, clock: .berlin(), bridge: Bridge(pause: .milliseconds(10)))
    _ = try phone.folder.lookAgain(Deadline())
    phone.teller.run = page.run
    phone.teller.pageHasLoaded()
  }

  private func ask(_ name: String, _ input: Any = NSNull()) async throws -> String {
    try await phone.bridge.ask(name, input)
  }

  // Notes and their folder

  @Test func `a note is listed, read and rewritten`() async throws {
    #expect(try await ask("files.list", ["folder": "tasks"]) == #"["tasks/Mine.md"]"#)
    #expect(try await ask("files.read", ["path": "tasks/Mine.md"]) == #""mine""#)
    #expect(try await ask("files.swap", ["path": "tasks/Mine.md", "was": "mine", "now": "new"]) == #"{"done":true}"#)
  }

  @Test func `a note that is not there is null to the page`() async throws {
    #expect(try await ask("files.read", ["path": "a.md"]) == "null")
    #expect(try await ask("files.swap", ["path": "a.md", "was": "old", "now": "new"]) == #"{"done":false,"is":null}"#)
  }

  @Test func `a note is moved, thrown away and removed`() async throws {
    #expect(try await ask("files.move", ["from": "tasks/Mine.md", "to": "archive/Mine.md"]) == "true")
    #expect(try await ask("files.trash", ["path": "archive/Mine.md"]) == "true")
    #expect(try await ask("files.remove", ["path": "timer.md"]) == "null")
  }

  @Test func `the folder that the person picks is in use from then on`() async throws {
    screen.picks = room.at("Vault")
    #expect(try await ask("folder.pick") == #"{"kind":"picked","name":"Vault"}"#)
    #expect(try await ask("files.list", ["folder": "tasks"]) == #"["tasks/Theirs.md"]"#)
    #expect(try await ask("folder.useOwn") == #"{"kind":"own","name":"Focus"}"#)
  }

  @Test func `nothing changes when the person picks no folder`() async throws {
    #expect(try await ask("folder.pick") == "null")
    #expect(try await ask("folder.current") == #"{"kind":"own","name":"Focus"}"#)
  }

  // Pings and the timer

  private let ring = ["id": "r", "day": "", "time": "", "title": "Time is up", "body": "", "taskId": NSNull()] as [String: Any]

  private func timer(_ ring: Any) -> [String: Any] {
    let (start, end) = ("2099-01-05T08:00:00.000Z", "2099-01-05T08:25:00.000Z")
    return ["title": "Paint", "step": "Open the tin", "startsAt": start, "endsAt": end, "ring": ring]
  }

  @Test func `the phone asks whether Focus may ring, and gives the answer`() async throws {
    #expect(try await ask("pings.allowed") == #""notAsked""#)
    #expect(try await ask("pings.ask") == #""yes""#)
    #expect(try await ask("pings.allowed") == #""yes""#)
  }

  @Test func `a press comes back with all of its ping, a null included`() async throws {
    #expect(try await ask("pings.set", ["pings": [ring.merging(["day": "2099-01-05", "time": "15:00"]) { $1 }]]) == "null")
    let ping = try #require(centre.requests.first.flatMap { Ping(in: $0.content) })
    await phone.pings.press(ping, .open)
    let kept = #"{"body":"","day":"2099-01-05","id":"r","taskId":null,"time":"15:00","title":"Time is up"}"#
    #expect(try await ask("pings.pressed") == #"[{"at":"2099-01-05T08:00:00.000Z","key":"open","ping":\#(kept)}]"#)
    #expect(try await ask("pings.done", ["count": 1]) == "null")
    #expect(try await ask("pings.pressed") == "[]")
  }

  @Test func `a timer is shown, and rings`() async throws {
    _ = try await ask("timer.show", timer(ring))
    #expect(screen.done == ["timer Paint, Open the tin, 1500 s"])
    #expect(centre.titles == ["Time is up"])
  }

  @Test func `a timer is taken away with its ring`() async throws {
    _ = try await ask("timer.show", timer(ring))
    _ = try await ask("timer.hide")
    #expect(screen.done.last == "no timer")
    #expect(centre.titles == [])
  }

  @Test func `a timer is shown without a ring while the phone may not ring`() async throws {
    _ = try await ask("timer.show", timer(NSNull()))
    #expect(screen.done == ["timer Paint, Open the tin, 1500 s"])
    #expect(centre.titles == [])
  }

  @Test func `a timer that ends before it starts rings as any other, and is not shown`() async throws {
    _ = try await ask("timer.show", timer(ring).merging(["startsAt": "2099-01-05T09:00:00.000Z"]) { $1 })
    #expect(centre.titles == ["Time is up"])
    #expect(screen.done == ["no timer"])
  }

  // The calendar and the rest

  @Test func `the calendar is read once the person allows it`() async throws {
    calendars.answer = .notAsked
    let day = ["from": "2099-01-05", "to": "2099-01-05"]
    await #expect(throws: Failure.self) { try await ask("calendar.read", day) }
    #expect(try await ask("calendar.ask") == #""yes""#)
    #expect(try await ask("calendar.allowed") == #""yes""#)
    calendars.happenings = [Happening(title: "Call", start: berlin("2099-01-05 15:00:00"))]
    let call = #"{"day":"2099-01-05","minutes":null,"time":"15:00","title":"Call"}"#
    #expect(try await ask("calendar.read", day) == #"{"allDay":[],"appointments":[\#(call)]}"#)
  }

  @Test func `the calendars that the person picks are the ones that count from then on`() async throws {
    calendars.happenings = [Happening(title: "Party", start: berlin("2099-01-05 15:00:00"), calendar: "family")]
    screen.picksCalendars = ["work"]
    #expect(try await ask("calendar.choose") == "null")
    let day = ["from": "2099-01-05", "to": "2099-01-05"]
    #expect(try await ask("calendar.read", day) == #"{"allDay":[],"appointments":[]}"#)
  }

  @Test func `the list of calendars opens with all of them ticked, and later with the ones that were picked`() async throws {
    for picks in [["work"], nil, ["family"]] as [Set<String>?] {
      screen.picksCalendars = picks
      _ = try await ask("calendar.choose")
    }
    // The second time the person changed their mind.
    #expect(screen.done == ["ticked: all", "ticked: work", "ticked: work"])
  }

  @Test func `there is no list of calendars while they may not be read, because it would be empty`() async throws {
    calendars.answer = .no
    await #expect(throws: Failure.self) { try await ask("calendar.choose") }
    #expect(screen.done == [])
  }

  @Test func `what the page gives for the widget lies on its shelf`() async throws {
    let entry = ["day": "2099-01-05", "time": "08:00", "label": "", "title": "Paint", "step": "Open the tin", "ahead": ""]
    #expect(try await ask("widget.set", ["entries": [entry]]) == "null")
    #expect(phone.widget.timeline(from: phone.clock.now()).first?.entry?.title == "Paint")
  }

  @Test func `settings are null before anything was saved, and then what was saved last`() async throws {
    #expect(try await ask("settings.load") == "null")
    for text in ["{\"look\":1}", "{\"look\":2}"] { _ = try await ask("settings.save", ["text": text]) }
    #expect(try await ask("settings.load") == #""{\"look\":2}""#)
  }

  @Test(arguments: [true, false])
  func `a copy goes out under its name, and the page hears whether it went anywhere`(isSent: Bool) async throws {
    screen.sends = isSent
    #expect(try await ask("copy.share", ["name": "Focus 2099-01-05.json", "text": "{}"]) == "\(isSent)")
    #expect(screen.done == ["share Focus 2099-01-05.json: {}"])
  }

  @Test func `a copy that the person picks comes as its text, and none as null`() async throws {
    #expect(try await ask("copy.pick") == "null")
    screen.picks = room.at("own/tasks/Mine.md")
    #expect(try await ask("copy.pick") == #""mine""#)
  }

  @Test func `the page can be felt, dresses the phone, and leads to its settings`() async throws {
    _ = try await ask("phone.feel", ["what": "win"])
    _ = try await ask("phone.dress", ["ground": "#101418", "dark": true, "follows": false])
    _ = try await ask("phone.dress", ["ground": "#F4F1EA", "dark": false, "follows": true])
    _ = try await ask("phone.openSettings")
    #expect(screen.done == ["feel win", "dress #101418 dark", "dress #F4F1EA light as the phone", "settings"])
  }

  // What the phone tells

  @Test func `back on the screen, the page hears what others changed while it was away`() async throws {
    let leaving = Task { await phone.left() }
    await page.settle()
    try room.write("own/tasks/Mine.md", "changed")
    await phone.cameBack()
    await page.settle()
    #expect(page.heard == ["filesChanged", "front"])
    await leaving.value
  }

  @Test(arguments: [true, false])
  func `what has rung is gone once the app is on the screen, also when it has only just started`(wasAway: Bool) async {
    if wasAway { phone.teller.leave() }
    centre.rung = ["Planned for now: Paint", "Time is up"]
    await phone.cameBack()
    #expect(centre.rung == [])
  }

  @Test func `a thought that had to be kept is in the tray once the app is back, and the page hears of it`() async throws {
    phone.teller.leave()
    try Thoughts(folder: phone.folder, drawer: room.at("drawer")).keep("Call the vet")
    await phone.cameBack()
    await page.settle()
    #expect(room.text("own/tray.md") == "- Call the vet\n")
    #expect(page.heard == ["filesChanged", "front"])
  }

  @Test func `the page hears of a press, and finds it kept`() async throws {
    await phone.pingDelegate.pressed(Ping(id: "a", day: "2099-01-05", time: "09:00", title: "", body: "", taskId: "Paint"), .open)
    await page.settle()
    #expect(page.heard == ["pressed"])
    #expect(try await phone.pings.pressed().map(\.key) == [.open])
  }

  @Test func `an app that has only just started is not back`() async {
    await phone.cameBack()
    await page.settle()
    #expect(page.heard == [])
  }

  @Test func `a page that asks for the keyboard is told that it may take it`() async throws {
    #expect(try await ask("phone.keyboard") == "null")
    await page.settle()
    #expect(page.heard == ["keyboard"])
  }

  @Test func `the page hears of an address that opened the app`() async {
    phone.wasOpened(by: URL(string: "focus://open?screen=capture")!)
    await page.settle()
    #expect(page.heard == ["opened"])
  }
}
