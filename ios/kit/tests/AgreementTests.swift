import Foundation
import Testing
@testable import FocusKit

/// Holds the kit against `src/app/phone.ts`, so that neither changes without the other.
@MainActor
struct AgreementTests {
  private let agreement: String
  private let calls: [String: Bridge.Call]

  init() throws {
    let repo = (0..<4).reduce(URL(filePath: #filePath)) { place, _ in place.deletingLastPathComponent() }
    agreement = try String(contentsOf: repo.appending(path: "src/app/phone.ts"), encoding: .utf8)
    let room = try Room()
    let phone = Phone(
      notes: room.url, drawer: room.url, shared: room.url, screen: PretendScreen(), centre: PretendCentre(),
      calendars: PretendCalendars())
    calls = phone.bridge.calls
  }

  @Test func `every call of the agreement is answered, and no other`() {
    let names = agreement.matches(of: /'(\w+\.\w+)': \(/).map { String($0.1) }
    #expect(Set(calls.keys) == Set(names))
  }

  @Test func `only the calls that the agreement says so of wait for the person`() throws {
    let sentence = try #require(agreement.firstMatch(of: /except those that wait for the person:([^.]|\.\w)*\./)?.0)
    let names = sentence.matches(of: /`(\w+\.\w+)`/).map { String($0.1) }
    #expect(Set(calls.filter(\.value.waitsForPerson).keys) == Set(names))
  }
}
