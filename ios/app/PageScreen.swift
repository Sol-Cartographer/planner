import FocusKit
import SwiftUI
import UIKit
import WebKit
import WidgetKit

/// The one screen of the app. The page fills it, and what the page cannot do by itself is done from here.
final class PageScreen: UIViewController, Screen {
  /// What the page wears, and until it says so what it wore last.
  private var worn = Dress.kept

  func show(_ page: WKWebView) {
    page.scrollView.bounces = false
    page.scrollView.contentInsetAdjustmentBehavior = .never
    // The ground and the icon's rings show through until the page has drawn itself.
    page.isOpaque = false
    #if DEBUG
      page.isInspectable = true
    #endif
    fill(with: page)
    wear(worn)
  }

  /**
   * The page ends where the keyboard begins, or a field at its foot would lie behind that. Behind its middle are the rings, in the
   * place that they have on the launch screen. They go along with it, so that they never show beside the page.
   */
  private func fill(with page: WKWebView) {
    let rings = UIImageView(image: UIImage(named: "Rings"))
    for part in [rings, page] {
      part.translatesAutoresizingMaskIntoConstraints = false
      view.addSubview(part)
    }
    view.keyboardLayoutGuide.usesBottomSafeArea = false
    NSLayoutConstraint.activate([
      page.topAnchor.constraint(equalTo: view.topAnchor),
      page.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      page.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      page.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
      rings.centerXAnchor.constraint(equalTo: page.centerXAnchor),
      rings.centerYAnchor.constraint(equalTo: page.centerYAnchor),
    ])
  }

  func pickFolder() async -> URL? { await FilePicker().pick(.folder, asCopy: false, over: self) }
  /// The page has only one kind of file to read: a copy of the notes that it made itself, as JSON.
  func pickFile() async -> URL? { await FilePicker().pick(.json, asCopy: true, over: self) }
  func pickCalendars(ticked: Set<String>?) async -> Set<String>? { await CalendarPicker().pick(ticked: ticked, over: self) }

  func share(_ file: URL) async -> Bool {
    await withCheckedContinuation { continuation in
      let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
      var isShared = false
      sheet.completionWithItemsHandler = { _, isDone, _, _ in
        isShared = isShared || isDone
        // It is also called for a way to share that was given up. That leads back to the sheet, where another may be picked.
        guard sheet.presentingViewController == nil || sheet.isBeingDismissed else { return }
        sheet.completionWithItemsHandler = nil
        continuation.resume(returning: isShared)
      }
      present(sheet, animated: true)
    }
  }

  func showTimer(_ title: String, step: String, time: ClosedRange<Date>) async {
    await LockScreenTimer.show(TimerAttributes(title: title, step: step, time: time))
  }

  func hideTimer() async { await LockScreenTimer.hide() }

  func feel(_ touch: Touch) {
    switch touch {
    case .tick: UIImpactFeedbackGenerator(style: .light).impactOccurred()
    case .win: UINotificationFeedbackGenerator().notificationOccurred(.success)
    }
  }

  func openSettings() { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) }

  func dress(_ ground: String, isDark: Bool, followsPhone: Bool) {
    // On the window it counts for the keyboard and Apple's sheets. It counts for the page as well, and one that follows the phone
    // would no longer hear whether that is dark.
    view.window?.overrideUserInterfaceStyle = followsPhone ? .unspecified : isDark ? .dark : .light
    let new = Dress(hex: ground, isDark: isDark)
    // The page says it each time it starts, and iOS lets a widget draw itself only so often.
    if new == worn { return }
    new.keep()
    WidgetCenter.shared.reloadAllTimelines()
    wear(new)
  }

  private func wear(_ dress: Dress) {
    worn = dress
    view.backgroundColor = UIColor(dress.ground)
    setNeedsStatusBarAppearanceUpdate()
  }

  override var preferredStatusBarStyle: UIStatusBarStyle { worn.isDark ? .lightContent : .darkContent }
}
