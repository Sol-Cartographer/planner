import SwiftUI
import WidgetKit

/// All that the app shows outside of itself.
@main
struct FocusWidgets: WidgetBundle {
  var body: some Widget {
    NextWidget()
    CatchWidget()
    CatchControl()
    TimerActivity()
  }
}
