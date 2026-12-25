import FocusKit
import SwiftUI
import WidgetKit

/// The one thing to do next, on the Home Screen and on the Lock Screen.
struct NextWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Next", provider: Moments()) { NextView(entry: $0.entry) }
      .configurationDisplayName("Next")
      .description("The one thing to do next, and its first step.")
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
  }
}

/// What the app has put on the shelf, for today and tomorrow. It says when there is something new, so iOS need not ask.
struct Moments: TimelineProvider {
  private func all() -> [WidgetMoment] { WidgetShelf(in: Places.shared).timeline(from: .now) }

  func placeholder(in context: Context) -> WidgetMoment { all()[0] }
  func getSnapshot(in context: Context, completion: @escaping @Sendable (WidgetMoment) -> Void) { completion(all()[0]) }

  func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<WidgetMoment>) -> Void) {
    completion(Timeline(entries: all(), policy: .never))
  }
}

struct NextView: View {
  /// Nil before the app has put anything there. Then only its name shows.
  let entry: WidgetEntry?

  @Environment(\.widgetFamily) private var family
  @Environment(\.showsWidgetContainerBackground) private var hasGround
  @Environment(\.widgetRenderingMode) private var mode
  /// How strong the smaller words are: they still have 4.5:1 on every ground that a theme can have.
  private let small = 0.8

  var body: some View {
    let dress = Dress.kept
    content
      // Where iOS takes the ground away or gives everything one colour, the colour of the words is its affair, too.
      .foregroundStyle(hasGround && mode == .fullColor ? dress.ink : .primary)
      .containerBackground(dress.ground, for: .widget)
      .widgetURL(Address.app)
  }

  @ViewBuilder private var content: some View {
    switch family {
    case .accessoryInline:
      Text(entry?.title ?? "Focus").privacySensitive()
    case .systemMedium:
      VStack(spacing: 8) {
        card(title: .title3.bold(), step: .callout)
        foot
      }
    default:
      card(title: .headline, step: .subheadline)
    }
  }

  private func card(title: Font, step: Font) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      if let entry {
        if !entry.label.isEmpty { Text(entry.label).font(.caption).opacity(small) }
        Text(entry.title).font(title).privacySensitive().layoutPriority(1)
        if !entry.step.isEmpty { Text(entry.step).font(step).privacySensitive() }
      } else {
        Text("Focus").font(title)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private var foot: some View {
    HStack {
      Text(entry?.ahead ?? "").font(.caption).lineLimit(1).privacySensitive().opacity(small)
      Spacer()
      Link(destination: Address.capture) {
        CatchLabel()
          .font(.caption.bold())
          .padding(.horizontal, 12)
          .padding(.vertical, 8)
          .background(.primary.opacity(0.12), in: .capsule)
      }
    }
  }
}
