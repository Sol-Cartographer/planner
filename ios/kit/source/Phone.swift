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
  private var isOnScreen = true
  /// The look at the folder that is under way, if one is.
  private var look: Task<Void, Never>?
  /// The notes that others have changed, until the page has heard of them.
  private var changed: [String] = []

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

  /// Gives a web view that shows the page. `index` is the page's `index.html`. What it asks about the notes waits until they are found.
  public func open(_ index: URL) -> WKWebView {
    let page = Page(index, bridge: bridge, teller: teller)
    self.page = page
    page.load()
    Task { await lookAtFolder() }
    return page.view
  }

  /// An address opened the app: `focus://open`, alone or with more.
  public func wasOpened(by url: URL) {
    teller.tell(.opened(url.absoluteString))
  }

  /// The app has left the screen. It has to stay awake until this returns, because the page saves as it goes.
  public func left() async {
    isOnScreen = false
    teller.leave()
    folder.leave()
    await bridge.finished()
  }

  /// The app is on the screen again. When it has only just started, that is no news.
  public func cameBack() async {
    centre.clearRung()
    isOnScreen = true
    guard teller.isAway else { return }
    await lookAtFolder()
    // It may have left once more meanwhile. Then the page hears of all this at the next return.
    guard isOnScreen else { return }
    teller.comeBack(changed: changed)
    changed = []
  }

  /// Before anybody has touched the page, keys do not go to it, and no field in it gets the keyboard, whatever a script does.
  func giveKeyboard() {
    page?.view.becomeFirstResponder()
    teller.tell(.keyboard)
  }

  /// For the calls that find no folder. One look is enough for all that come while it is under way.
  func lookForFolder() async {
    if let look { await look.value } else { await lookAtFolder() }
  }

  /// Finds the folder, and the notes in it that others have changed. One look comes after the other.
  private func lookAtFolder() async {
    while let look { await look.value }
    let next = Task {
      // The thoughts that had to be kept go first, so that the page hears of the tray as of any other note. It does not wait long.
      try? await thoughts.bring(within: .seconds(2))
      let found = try? await inTime(.seconds(10)) { [folder] deadline in try await offMain { try folder.lookAgain(deadline) } }
      changed += found ?? []
      // The app may have left meanwhile, and iOS ends one that goes on watching a folder.
      if !isOnScreen { folder.leave() }
      look = nil
    }
    look = next
    await next.value
  }
}
