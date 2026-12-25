import WebKit

/**
 * Answers the page. What it asks comes as `{ name, input }`, and the answer goes back as plain JSON or as an error.
 * Calls of the same name are carried out in the order they came. Those of other names do not wait for them.
 */
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  struct Call {
    let waitsForPerson: Bool
    let work: @Sendable (Data, Deadline) async throws -> Data
  }

  private(set) var calls: [String: Call] = [:]
  private var lastOf: [String: Task<Data, Error>] = [:]
  private var arrived = 0
  private var underWay = 0
  private let limit: Duration
  private let pause: Duration

  /// `limit` is how long the page waits for an answer, and `pause` how long it takes at most to come up with its next call.
  init(limit: Duration = .seconds(10), pause: Duration = .seconds(1)) {
    self.limit = limit
    self.pause = pause
  }

  /// Says how a call is answered. Whatever changes something calls `commit()` on the deadline right before it does.
  func answer<Input: Decodable & Sendable, Answer: Encodable & Sendable>(
    _ name: String, _ type: Input.Type, waitsForPerson: Bool = false,
    _ answer: @escaping @Sendable (Input, Deadline) async throws -> Answer
  ) {
    calls[name] = Call(waitsForPerson: waitsForPerson) { input, deadline in
      let input = try JSONDecoder().decode(type, from: input)
      return try JSONEncoder().encode(await answer(input, deadline))
    }
  }

  /// The same for a call that has no answer.
  func carryOut<Input: Decodable & Sendable>(
    _ name: String, _ type: Input.Type, _ action: @escaping @Sendable (Input, Deadline) async throws -> Void
  ) {
    answer(name, type) { input, deadline in
      try await action(input, deadline)
      return Nothing()
    }
  }

  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void
  ) {
    let answer = receive(message.body)
    Task {
      do {
        replyHandler(try JSONSerialization.jsonObject(with: await answer.value, options: .fragmentsAllowed), nil)
      } catch {
        replyHandler(nil, error.localizedDescription)
      }
    }
  }

  /// The answer to the body of a message, as JSON. The call has its place in the order by the time this returns.
  func receive(_ body: Any) -> Task<Data, Error> {
    guard let message = body as? [String: Any], JSONSerialization.isValidJSONObject(message),
      let name = message["name"] as? String, let call = calls[name]
    else { return Task { throw Failure("The phone does not know this call.") } }
    let input = Result { try JSONSerialization.data(withJSONObject: message["input"] ?? NSNull(), options: .fragmentsAllowed) }

    let before = lastOf[name]
    if !call.waitsForPerson { (arrived, underWay) = (arrived + 1, underWay + 1) }
    let answer = Task {
      defer { if !call.waitsForPerson { underWay -= 1 } }
      return try await inTime(call.waitsForPerson ? nil : limit) { deadline in
        _ = await before?.result
        return try await call.work(input.get(), deadline)
      }
    }
    lastOf[name] = answer
    return answer
  }

  /**
   * Returns once nothing is under way any more, apart from what waits for the person. A quiet moment has to go by first,
   * because one call brings the next: the page reads a note, and only then it writes it.
   */
  func finished() async {
    var seen: Int
    repeat {
      seen = arrived
      try? await Task.sleep(for: pause)
    } while underWay > 0 || arrived > seen
  }
}
