import SwiftUI
import WidgetKit

/// A circle on the Lock Screen that opens Focus where a thought is caught.
struct CatchWidget: Widget {
  var body: some WidgetConfiguration {
    // It looks the same at every moment.
    StaticConfiguration(kind: "Catch", provider: Moments()) { _ in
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
