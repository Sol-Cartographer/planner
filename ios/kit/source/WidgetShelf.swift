import Foundation
import WidgetKit

/// From this moment on the widget shows this entry, or only the name when there is none.
public struct WidgetMoment: TimelineEntry, Equatable, Sendable {
  public let date: Date
  public let entry: WidgetEntry?
}

/// What the widget shows, on a shelf that the app and the widget share: they run apart from each other.
public struct WidgetShelf: Sendable {
  private let entries: Kept<[WidgetEntry]>
  private let clock: WallClock

  /// `folder` is the one that both of them may open.
  public init(in folder: URL) {
    self.init(in: folder, clock: WallClock())
  }

  init(in folder: URL, clock: WallClock) {
    entries = Kept(file: folder.appending(path: "widget.json"))
    self.clock = clock
  }

  func put(_ new: [WidgetEntry]) throws { try entries.save(new) }

  /// What the widget shows now, and all that follows. An entry shows from its day and time until the next one.
  public func timeline(from now: Date) -> [WidgetMoment] {
    let moments = ((try? entries.load()) ?? []).compactMap { entry in
      (try? clock.moment(entry.day, entry.time)).map { WidgetMoment(date: $0, entry: entry) }
    }
    let shown = moments.last { $0.date <= now }?.entry
    return [WidgetMoment(date: now, entry: shown)] + moments.filter { $0.date > now }
  }
}
