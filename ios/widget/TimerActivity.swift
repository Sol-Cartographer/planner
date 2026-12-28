import SwiftUI
import WidgetKit

/// The timer on the Lock Screen and in the Dynamic Island. iOS counts by itself, and draws it once more when the time is up.
struct TimerActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TimerAttributes.self) { context in
      let dress = Dress.kept
      TimerCard(timer: context.attributes, isOver: context.isStale)
        .padding()
        .foregroundStyle(dress.ink)
        .tint(dress.ink)
        .activityBackgroundTint(dress.ground)
        .activitySystemActionForegroundColor(dress.ink)
    } dynamicIsland: { context in
      let (timer, isOver) = (context.attributes, context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          // Clear of the round corners, which would cut off the ends of the line.
          TimerCard(timer: timer, isOver: isOver).tint(.white).padding([.horizontal, .bottom], 8)
        }
      } compactLeading: {
        ring(timer.time)
      } compactTrailing: {
        TimeLeft(time: timer.time, isOver: isOver).font(.subheadline).frame(maxWidth: 52)
      } minimal: {
        ring(timer.time)
      }
    }
  }

  private func ring(_ time: ClosedRange<Date>) -> some View {
    TimeGone(time: time).progressViewStyle(.circular).tint(.white).accessibilityLabel("Timer")
  }
}

/// What is being done, and how much time is left for it. Once that is up, nothing else is said.
struct TimerCard: View {
  let timer: TimerAttributes
  let isOver: Bool

  var body: some View {
    if isOver {
      TimeLeft(time: timer.time, isOver: true).font(.headline).frame(maxWidth: .infinity)
    } else {
      VStack(spacing: 12) {
        HStack {
          VStack(alignment: .leading) {
            Text(timer.title).font(.headline).privacySensitive()
            if !timer.step.isEmpty { Text(timer.step).font(.subheadline).privacySensitive() }
          }
          .lineLimit(2)
          .frame(maxWidth: .infinity, alignment: .leading)
          TimeLeft(time: timer.time, isOver: false).font(.title).frame(width: 100, alignment: .trailing)
        }
        TimeGone(time: timer.time).accessibilityHidden(true)
      }
    }
  }
}

struct TimeLeft: View {
  let time: ClosedRange<Date>
  let isOver: Bool

  var body: some View {
    Group {
      if isOver { Text("Time is up") } else { Text(timerInterval: time).monospacedDigit().multilineTextAlignment(.trailing) }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.5)
  }
}

/// A line or a ring that fills. It has no words, because `TimeLeft` stands beside it.
struct TimeGone: View {
  let time: ClosedRange<Date>

  var body: some View {
    ProgressView(timerInterval: time, countsDown: false) {
    } currentValueLabel: {
    }
  }
}
