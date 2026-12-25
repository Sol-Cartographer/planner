import Foundation

/**
 * Tells the page what the phone has to say, one thing after the other. A page that has not loaded hears nothing, and one that
 * is not on the screen stands still, so the news waits for both.
 */
@MainActor
final class Teller {
  /// Runs a script in the page. False when there is no page to run it.
  var run: (String) async -> Bool = { _ in false }
  private(set) var isAway = false
  private var hasLoaded = false
  private var untold: [PhoneNews] = []
  private var whileAway: [PhoneNews] = []
  private var isTelling = false

  func tell(_ news: PhoneNews) {
    if isAway { whileAway.append(news) } else { untold.append(news) }
    goOn()
  }

  func pageHasLoaded() {
    hasLoaded = true
    goOn()
  }

  func pageIsGone() { hasLoaded = false }

  func leave() { isAway = true }

  /// The page first hears which notes have changed, so that it acts on nothing that no longer holds.
  func comeBack(changed paths: [String]) {
    isAway = false
    if !paths.isEmpty { untold.append(.filesChanged(paths)) }
    untold += [.front] + whileAway
    whileAway = []
    goOn()
  }

  private func goOn() {
    if isTelling { return }
    isTelling = true
    Task {
      // The page can be gone before anyone has said so. Then the news stays, and is told once the page has loaded again.
      while hasLoaded, let news = untold.first, await run(Self.script(news)) { untold.removeFirst() }
      isTelling = false
    }
  }

  /// JSON is JavaScript, too, so a thought may hold any character.
  static func script(_ news: PhoneNews) -> String {
    let json = (try? JSONEncoder().encode(news)) ?? Data()
    return "window.focusFromPhone(\(String(decoding: json, as: UTF8.self)))"
  }
}
