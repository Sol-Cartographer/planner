import Foundation
import Synchronization

/**
 * Notices what others do with the notes. While the app is on the screen the phone says when something happens in the folder.
 * What it was is found by comparing the notes with how the page knows them. So the same look also finds what happened while
 * the app was away, and never takes a change of Focus's own for news.
 */
final class Watch: NSObject, NSFilePresenter, Sendable {
  /// Every note as the page knows it. Whoever changes one for the page says so here, in one step with the change.
  let known = Mutex<[String: Stamp]>([:])
  let presentedItemURL: URL?
  let presentedItemOperationQueue = OperationQueue()

  private let root: URL
  private let trash: String
  private let pause: TimeInterval
  private let tell: @Sendable ([String]) -> Void
  private let isLookingSoon = Atomic(false)

  /// `pause` is for how many seconds it waits after something has happened, so that what happens together is told together.
  init(root: URL, trash: String, pause: TimeInterval = 0.3, tell: @escaping @Sendable ([String]) -> Void) {
    self.root = root
    self.trash = trash
    self.pause = pause
    self.tell = tell
    presentedItemURL = root
    super.init()
    let stamps = look() ?? [:]
    known.withLock { $0 = stamps }
  }

  func begin() { if !isOn { NSFileCoordinator.addFilePresenter(self) } }

  /// For when the app leaves the screen, because iOS ends an app that goes on watching.
  func end() { NSFileCoordinator.removeFilePresenter(self) }

  private var isOn: Bool { NSFileCoordinator.filePresenters.contains { $0 === self } }

  /// The notes that are not as the page knows them. From now on it does.
  func changes() -> [String] {
    guard let there = look() else { return [] }
    return known.withLock { known in
      let suspects = Set(there.keys).union(known.keys).filter { there[$0] != known[$0] && !$0.hasPrefix("\(trash)/") }
      // Looked at once more, because Focus itself may have changed one meanwhile.
      return suspects.sorted().filter { path in
        let stamp = Stamp(of: root.appending(path: path))
        defer { known[path] = stamp }
        return stamp != known[path]
      }
    }
  }

  /// How every note looks now. Nil when the folder cannot be looked through, which does not mean that its notes are gone.
  private func look() -> [String: Stamp]? {
    guard (try? root.checkResourceIsReachable()) == true, let paths = try? notes(under: root) else { return nil }
    let stamps = paths.map { path in (path, Stamp(of: root.appending(path: path))) }
    return Dictionary(uniqueKeysWithValues: stamps).compactMapValues { $0 }
  }

  func presentedSubitemDidChange(at url: URL) { lookSoon() }
  func presentedSubitemDidAppear(at url: URL) { lookSoon() }
  func presentedSubitem(at oldURL: URL, didMoveTo newURL: URL) { lookSoon() }

  private func lookSoon() {
    if isLookingSoon.exchange(true, ordering: .relaxed) { return }
    DispatchQueue.global().asyncAfter(deadline: .now() + pause) { [self] in
      isLookingSoon.store(false, ordering: .relaxed)
      // What happens after the app has left is found when it comes back.
      let paths = isOn ? changes() : []
      if !paths.isEmpty { tell(paths) }
    }
  }
}
