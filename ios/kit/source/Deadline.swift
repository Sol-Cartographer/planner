import Foundation
import Synchronization

/**
 * The time a call of the page has. Once it is up the page is told that the call failed, and then nothing of it may happen any
 * more. So whatever changes something calls `commit()` right before it, and from there on the time cannot run out.
 */
final class Deadline: Sendable {
  private enum State { case open, changing, over }

  private let state = Mutex(State.open)
  private let giveUp = Mutex<(@Sendable () -> Void)?>(nil)

  func commit() throws {
    try state.withLock { state in
      if state == .over { throw Failure("That took too long, so nothing was changed.") }
      state = .changing
    }
  }

  /// `giveUp` ends a wait for others that would otherwise go on.
  func whenOver(_ giveUp: @escaping @Sendable () -> Void) {
    self.giveUp.withLock { $0 = giveUp }
    if state.withLock({ $0 == .over }) { giveUp() }
  }

  /// False when the time was up first.
  fileprivate func finish() -> Bool {
    state.withLock { state in
      defer { state = .over }
      return state != .over
    }
  }

  /// False when the work is done, or is changing something and has to be waited for.
  fileprivate func runOut() -> Bool {
    let isFirst = state.withLock { state in
      defer { if state == .open { state = .over } }
      return state == .open
    }
    if isFirst { giveUp.withLock { $0 }?() }
    return isFirst
  }
}

/// What `work` gives, or an error once the time is up. Without a limit it is waited for as long as it takes.
func inTime<Answer: Sendable>(
  _ limit: Duration?, _ work: @escaping @Sendable (Deadline) async throws -> Answer
) async throws -> Answer {
  let deadline = Deadline()
  return try await withCheckedThrowingContinuation { continuation in
    Task {
      do {
        let answer = try await work(deadline)
        if deadline.finish() { continuation.resume(returning: answer) }
      } catch {
        if deadline.finish() { continuation.resume(throwing: error) }
      }
    }
    Task {
      guard let limit else { return }
      try? await Task.sleep(for: limit)
      if deadline.runOut() { continuation.resume(throwing: Failure("That took too long.")) }
    }
  }
}

/// Does work that can take a while. Swift shares out only a few threads of its own, and none of them may stand still.
func offMain<Answer: Sendable>(_ work: @escaping @Sendable () throws -> Answer) async throws -> Answer {
  try await withCheckedThrowingContinuation { continuation in
    DispatchQueue.global(qos: .userInitiated).async { continuation.resume(with: Result(catching: work)) }
  }
}

/// Why something was not done.
struct Failure: LocalizedError {
  let errorDescription: String?

  init(_ words: String) { errorDescription = words }
}
