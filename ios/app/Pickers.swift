import EventKitUI
import UIKit
import UniformTypeIdentifiers

/// One of Apple's sheets, and the wait for what the person picks in it. To swipe it away is to pick nothing.
@MainActor
class PickerSheet<Picked: Sendable>: NSObject, UIAdaptivePresentationControllerDelegate {
  private var waiting: CheckedContinuation<Picked?, Never>?

  func show(_ sheet: UIViewController, over screen: UIViewController) async -> Picked? {
    sheet.presentationController?.delegate = self
    screen.present(sheet, animated: true)
    return await withCheckedContinuation { waiting = $0 }
  }

  func finish(_ picked: Picked?) {
    waiting?.resume(returning: picked)
    waiting = nil
  }

  func presentationControllerDidDismiss(_ controller: UIPresentationController) { finish(nil) }
}

/// Picks a file or a folder in Apple's Files.
final class FilePicker: PickerSheet<URL>, UIDocumentPickerDelegate {
  func pick(_ type: UTType, asCopy: Bool, over screen: UIViewController) async -> URL? {
    let files = UIDocumentPickerViewController(forOpeningContentTypes: [type], asCopy: asCopy)
    files.delegate = self
    return await show(files, over: screen)
  }

  func documentPicker(_ files: UIDocumentPickerViewController, didPickDocumentsAt picked: [URL]) { finish(picked.first) }
  func documentPickerWasCancelled(_ files: UIDocumentPickerViewController) { finish(nil) }
}

/// Ticks calendars in Apple's own list of them.
final class CalendarPicker: PickerSheet<Set<String>>, @MainActor EKCalendarChooserDelegate {
  func pick(ticked: Set<String>?, over screen: UIViewController) async -> Set<String>? {
    let store = EKEventStore()
    let list = EKCalendarChooser(selectionStyle: .multiple, displayStyle: .allCalendars, entityType: .event, eventStore: store)
    list.selectedCalendars = Set(store.calendars(for: .event).filter { ticked?.contains($0.calendarIdentifier) ?? true })
    list.showsDoneButton = true
    list.showsCancelButton = true
    list.delegate = self
    return await show(UINavigationController(rootViewController: list), over: screen)
  }

  func calendarChooserDidFinish(_ list: EKCalendarChooser) {
    let ticked = Set(list.selectedCalendars.map(\.calendarIdentifier))
    list.dismiss(animated: true) { self.finish(ticked) }
  }

  func calendarChooserDidCancel(_ list: EKCalendarChooser) {
    list.dismiss(animated: true) { self.finish(nil) }
  }
}
