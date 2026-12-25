import Foundation
import Synchronization
import Testing
@testable import FocusKit

private struct Word: Codable, Sendable { let word: String }

@MainActor
struct BridgeTests {
  private let bridge = Bridge(pause: .milliseconds(100))
  /// One where the time is soon up.
  private let hasty = Bridge(limit: .milliseconds(50))

  @Test func `a call is given its input, and its answer goes back`() async throws {
    bridge.answer("say", Word.self) { input, _ in Word(word: "\(input.word)!") }
    #expect(try await bridge.ask("say", ["word": "hello"]) == #"{"word":"hello!"}"#)
  }

  @Test func `an answer that is null comes as null`() async throws {
    bridge.answer("find", Nothing.self) { _, _ in nil as String? }
    #expect(try await bridge.ask("find") == "null")
  }

  @Test func `a call that the phone does not know fails`() async {
    await #expect(throws: Failure.self) { try await bridge.ask("dance") }
  }

  @Test func `a call with the wrong input fails`() async {
    bridge.answer("say", Word.self) { input, _ in input }
    await #expect(throws: DecodingError.self) { try await bridge.ask("say", ["words": 3]) }
  }

  @Test func `calls of the same name are carried out in the order they came`() async throws {
    let said = Mutex<[String]>([])
    bridge.carryOut("say", Word.self) { input, _ in
      if input.word == "slow" { try await Task.sleep(for: .milliseconds(10)) }
      said.withLock { $0.append(input.word) }
    }
    let answers = ["slow", "quick"].map { bridge.receive(["name": "say", "input": ["word": $0]]) }
    for answer in answers { _ = try await answer.value }
    #expect(said.withLock { $0 } == ["slow", "quick"])
  }

  @Test func `a call does not wait for one of another name`() async throws {
    bridge.answer("wait", Nothing.self) { _, _ in try await never() }
    bridge.answer("say", Word.self) { input, _ in input.word }
    _ = bridge.receive(["name": "wait"])
    #expect(try await bridge.ask("say", ["word": "now"]) == #""now""#)
  }

  @Test func `a call that is not answered in time fails`() async {
    hasty.answer("wait", Nothing.self) { _, _ in try await never() }
    await #expect(throws: Failure.self) { try await hasty.ask("wait") }
  }

  @Test func `the time that a call waits for its turn counts`() async {
    hasty.answer("wait", Nothing.self) { _, _ in try await never() }
    let answers = [1, 2].map { _ in hasty.receive(["name": "wait"]) }
    for answer in answers { await #expect(throws: Failure.self) { try await answer.value } }
  }

  @Test func `a call that waits for the person has no limit`() async throws {
    hasty.answer("wait", Nothing.self, waitsForPerson: true) { _, _ in
      try await Task.sleep(for: .milliseconds(100))
      return true
    }
    #expect(try await hasty.ask("wait") == "true")
  }

  @Test func `a call that ran out of time can change nothing afterwards`() async throws {
    let (changes, change) = AsyncStream.makeStream(of: Bool.self)
    hasty.carryOut("write", Nothing.self) { _, deadline in
      try? await Task.sleep(for: .milliseconds(100))
      change.yield((try? deadline.commit()) != nil)
    }
    await #expect(throws: Failure.self) { try await hasty.ask("write") }
    #expect(await changes.next() == false)
  }

  @Test func `a call that has begun to change something is waited for`() async throws {
    hasty.answer("write", Nothing.self) { _, deadline in
      try deadline.commit()
      try await Task.sleep(for: .milliseconds(100))
      return true
    }
    #expect(try await hasty.ask("write") == "true")
  }

  @Test func `nothing is finished while a call is under way`() async throws {
    let isWritten = Mutex(false)
    bridge.carryOut("write", Nothing.self) { _, _ in
      try await Task.sleep(for: .milliseconds(150))
      isWritten.withLock { $0 = true }
    }
    _ = bridge.receive(["name": "write"])
    await bridge.finished()
    #expect(isWritten.withLock { $0 })
  }

  @Test func `nothing is finished between the reading of a note and the writing of it`() async throws {
    // The pause of the app, because other tests can hold up this thread for longer than a moment.
    let bridge = Bridge()
    let isWritten = Mutex(false)
    bridge.answer("read", Nothing.self) { _, _ in "text" }
    bridge.carryOut("write", Nothing.self) { _, _ in isWritten.withLock { $0 = true } }
    let page = Task {
      _ = try await bridge.ask("read")
      try await Task.sleep(for: .milliseconds(1))
      _ = try await bridge.ask("write")
    }
    await bridge.finished()
    #expect(isWritten.withLock { $0 })
    try await page.value
  }

  @Test func `what waits for the person does not keep the app awake`() async {
    bridge.answer("pick", Nothing.self, waitsForPerson: true) { _, _ in try await never() }
    _ = bridge.receive(["name": "pick"])
    await bridge.finished()
  }
}

/// Work that gets no answer while the test runs.
private func never() async throws -> Bool {
  try await Task.sleep(for: .seconds(600))
  return true
}
