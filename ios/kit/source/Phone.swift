import EventKit
import UserNotifications
import WebKit

/**
 * The phone's side of `src/app/phone.ts`, put together. The app makes one of these when it starts, gives it what only the app
 * can do (`Screen`), and tells it when it leaves the screen and comes back.
 */
@MainActor
public final class Phone {
  /// The notification centre needs it before the app has finished starting, or a press that started the app is lost.
  public let pingDelegate: PingDelegate

  let bridge: Bridge
  let folder: FolderInUse
  let pings: Pings
  let centre: any NotificationCentre
  let calendars: any Calendars
  /// The identifiers of the calendars that count. All do until the person has picked some.
  let chosenCalendars: Kept<Set<String>>
  let widget: WidgetShelf
  let settings: Kept<String>
  let clock: WallClock
  let screen: any Screen
  let teller = Teller()
  private let thoughts: Thoughts
  private var page: Page?

  /**
   * `notes` is the app's own folder for notes, which the Files app shows. `drawer` is the one for what the app keeps to itself,
   * and `shared` one that its widget may open too.
   */
  public convenience init(notes: URL, drawer: URL, shared: URL, screen: any Screen) {
    let centre = UNUserNotificationCenter.current()
    self.init(notes: notes, drawer: drawer, shared: shared, screen: screen, centre: centre, calendars: EKEventStore())
  }

  init(
    notes: URL, drawer: URL, shared: URL, screen: any Screen, centre: any NotificationCentre,
    calendars: any Calendars, clock: WallClock = WallClock(), bridge: Bridge = Bridge()
  ) {
    let pings = Pings(centre: centre, drawer: drawer, clock: clock)
    self.pings = pings
    self.bridge = bridge
    self.centre = centre
    self.calendars = calendars
    self.clock = clock
    self.screen = screen
    widget = WidgetShelf(in: shared, clock: clock)
    settings = Kept(file: drawer.appending(path: "settings.json"))
    chosenCalendars = Kept(file: drawer.appending(path: "calendars.json"))
    folder = FolderInUse(own: notes, drawer: drawer) { [teller] paths in
      Task { @MainActor in teller.tell(.filesChanged(paths)) }
    }
    thoughts = Thoughts(folder: folder, drawer: drawer)
    pingDelegate = PingDelegate { [teller] ping, key in
      await pings.press(ping, key)
      await teller.tell(.pressed)
    }
    answerThePage()
  }

  /// Gives a web view that shows the page as soon as the folder with the notes is found. `index` is the page's `index.html`.
  public func open(_ index: URL) -> WKWebView {
    let page = Page(index, bridge: bridge, teller: teller)
    self.page = page
    Task {
      _ = await lookAgain()
      page.load()
    }
    return page.view
  }

  /// An address opened the app: `focus://open`, alone or with more.
  public func wasOpened(by url: URL) {
    teller.tell(.opened(url.absoluteString))
  }

  /// The app has left the screen. It has to stay awake until this returns, because the page saves as it goes.
  public func left() async {
    teller.leave()
    folder.leave()
    await bridge.finished()
  }

  /// The app is on the screen again. When it has only just started, that is no news.
  public func cameBack() async {
    if teller.isAway { teller.comeBack(changed: await lookAgain()) }
  }

  /// Before anybody has touched the page, keys do not go to it, and no field in it gets the keyboard, whatever a script does.
  func giveKeyboard() {
    page?.view.becomeFirstResponder()
    teller.tell(.keyboard)
  }

  /// The notes that others have changed since the app left.
  private func lookAgain() async -> [String] {
    // The thoughts that had to be kept go first, so that the page hears of the tray as of any other note. It does not wait long.
    try? await thoughts.bring(within: .seconds(2))
    return (try? await inTime(.seconds(10)) { [folder] deadline in try await offMain { try folder.lookAgain(deadline) } }) ?? []
  }
}
