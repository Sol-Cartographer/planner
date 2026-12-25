import ActivityKit

/**
 * Puts the timer on the Lock Screen, and takes it off. iOS knows what is there, also when the app has ended meanwhile, so
 * nothing is remembered here.
 */
enum LockScreenTimer {
  static func show(_ timer: TimerAttributes) async {
    // The page hands its timer over each time it starts, and the same one stays as it is.
    if Activity<TimerAttributes>.activities.contains(where: { $0.attributes == timer }) { return }
    await hide()
    // The person may not allow it, and iOS may have no room for it. It rings all the same.
    _ = try? Activity.request(attributes: timer, content: .init(state: .init(), staleDate: timer.time.upperBound))
  }

  static func hide() async {
    for activity in Activity<TimerAttributes>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
  }
}
