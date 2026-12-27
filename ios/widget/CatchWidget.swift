import SwiftUI
import WidgetKit

/// A circle on the Lock Screen that opens Focus where a thought is caught.
struct CatchWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Catch", provider: OneMoment()) { _ in
      ZStack {
        AccessoryWidgetBackground()
        CatchLabel().labelStyle(.iconOnly).font(.title2)
      }
      .containerBackground(.clear, for: .widget)
      .widgetURL(Address.capture)
    }
    .configurationDisplayName("Catch a thought")
    .description("Write down what is on your mind, before it is gone.")
    .supportedFamilies([.accessoryCircular])
  }
}

/// The circle looks the same at every moment, so there is only one.
struct OneMoment: TimelineProvider {
  struct Entry: TimelineEntry { let date = Date.now }

  func placeholder(in context: Context) -> Entry { Entry() }
  func getSnapshot(in context: Context, completion: @escaping @Sendable (Entry) -> Void) { completion(Entry()) }

  func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [Entry()], policy: .never))
  }
}

/// The same for the Control Center and the Action button.
struct CatchControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "CatchControl") {
      ControlWidgetButton(action: OpenCapture()) { CatchLabel() }
    }
    .displayName("Catch a thought")
    .description("Write down what is on your mind, before it is gone.")
  }
}

struct CatchLabel: View {
  var body: some View { Label("Catch a thought", systemImage: "bubble.and.pencil") }
}
