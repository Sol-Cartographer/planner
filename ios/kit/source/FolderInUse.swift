import Foundation
import Synchronization

/// Which folder the notes are in: the app's own, or one the person picked.
final class FolderInUse: Sendable {
  /// After a restart the address of a picked folder opens nothing, only a bookmark does.
  private struct Picked: Codable {
    let name: String
    let bookmark: Data
  }

  private let own: URL
  private let picked: Kept<Picked>
  private let tell: @Sendable ([String]) -> Void
  private let inUse = Mutex<Notes?>(nil)

  /// `own` is the app's own folder for notes, `drawer` the one for what it keeps to itself. `tell` hears what others change.
  init(own: URL, drawer: URL, tell: @escaping @Sendable ([String]) -> Void = { _ in }) {
    self.own = own
    self.tell = tell
    picked = Kept(file: drawer.appending(path: "folder.json"))
  }

  /// Which one it is, also while it is out of reach.
  func home() throws -> Home {
    guard let picked = try picked.load() else { return Home(kind: .own, name: "Focus") }
    return Home(kind: .picked, name: picked.name)
  }

  /// The notes in it. An error while it is out of reach, because no notes would read as none left.
  func notes() throws -> Notes {
    guard let notes = inUse.withLock({ $0 }), (try? notes.root.checkResourceIsReachable()) == true else {
      throw Failure("The folder with the notes is out of reach.")
    }
    return notes
  }

  /// The notes where the person wants them, before anybody watches over them.
  func find() throws -> Notes {
    guard let picked = try picked.load() else { return Notes(root: own, trash: "Trash") }
    var isWorn = false
    let folder = try URL(resolvingBookmarkData: picked.bookmark, bookmarkDataIsStale: &isWorn)
    // What the person picked for an app opens only after this, and stays open for as long as the app runs.
    _ = folder.startAccessingSecurityScopedResource()
    // Not over another one that the person has picked while this one was being found.
    if isWorn, try self.picked.load()?.bookmark == picked.bookmark { try? remember(folder) }
    return Notes(root: folder, trash: ".trash")
  }

  func use(picked folder: URL) throws -> Home {
    _ = folder.startAccessingSecurityScopedResource()
    try remember(folder)
    use(Notes(root: folder, trash: ".trash"))
    return try home()
  }

  func useOwn() throws -> Home {
    try picked.save(nil)
    use(Notes(root: own, trash: "Trash"))
    return try home()
  }

  /// Finds the folder if need be, and watches over its notes until `leave`. Gives those that others have changed since the last one.
  func enter(_ deadline: Deadline) throws -> [String] {
    if let watch = try? notes().watch {
      watch.begin()
      return watch.changes()
    }
    // It has not been looked for yet, or it was moved or out of reach.
    let last = inUse.withLock { $0?.watch }
    let found = try find()
    try deadline.commit()
    use(found, insteadOf: last)
    return []
  }

  /// To find a folder can take long. One that the person has picked meanwhile stays in use.
  func use(_ found: Notes, insteadOf last: Watch?) {
    if inUse.withLock({ $0?.watch === last }) { use(found) }
  }

  func leave() { inUse.withLock { $0 }?.watch?.end() }

  private func use(_ found: Notes) {
    let watch = Watch(root: found.root, trash: found.trash, tell: tell)
    leave()
    inUse.withLock { $0 = Notes(root: found.root, trash: found.trash, watch: watch) }
    watch.begin()
  }

  private func remember(_ folder: URL) throws {
    let name = try folder.resourceValues(forKeys: [.localizedNameKey]).localizedName ?? folder.lastPathComponent
    try picked.save(Picked(name: name, bookmark: folder.bookmarkData()))
  }
}
