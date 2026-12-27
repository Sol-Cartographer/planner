// What the page and the phone hand each other, word for word as `src/app/phone.ts` agrees on it.

struct Ping: Codable, Equatable, Sendable {
  let id: String
  var day: String
  var time: String
  let title: String
  let body: String
  @OrNull var taskId: String?
}

enum PingKey: String, Codable, Sendable { case open, start, later, notToday }

struct Press: Codable, Equatable, Sendable {
  let ping: Ping
  let key: PingKey
  let at: String
}

enum Allowed: String, Codable, Sendable { case yes, no, notAsked }

struct Home: Codable, Equatable, Sendable {
  enum Kind: String, Codable, Sendable { case own, picked }

  let kind: Kind
  let name: String
}

struct Swap: Encodable, Equatable, Sendable {
  let done: Bool
  let `is`: OrNull<String>?

  static let done = Swap(done: true, is: nil)

  static func says(_ text: String?) -> Swap {
    Swap(done: false, is: OrNull(wrappedValue: text))
  }
}

struct Outside: Codable, Equatable, Sendable {
  struct Appointment: Codable, Equatable, Sendable {
    let day: String
    let time: String
    let title: String
    @OrNull var minutes: Int?
  }

  struct AllDay: Codable, Equatable, Sendable {
    let day: String
    let title: String
  }

  var appointments: [Appointment] = []
  var allDay: [AllDay] = []
}

public struct WidgetEntry: Codable, Equatable, Sendable {
  let day: String
  let time: String
  public let label: String
  public let title: String
  public let step: String
  public let ahead: String
}

struct PhoneNews: Encodable, Equatable, Sendable {
  let name: String
  var url: String?
  var paths: [String]?

  static let front = PhoneNews(name: "front")
  static let pressed = PhoneNews(name: "pressed")
  static let keyboard = PhoneNews(name: "keyboard")
  static func opened(_ url: String) -> PhoneNews { PhoneNews(name: "opened", url: url) }
  static func filesChanged(_ paths: [String]) -> PhoneNews { PhoneNews(name: "filesChanged", paths: paths) }
}

/// A field that is null in the JSON when it holds nothing. Swift by itself would leave it out.
@propertyWrapper
struct OrNull<Value: Codable & Equatable & Sendable>: Codable, Equatable, Sendable {
  var wrappedValue: Value?

  init(wrappedValue: Value?) { self.wrappedValue = wrappedValue }
  init(from decoder: Decoder) throws { wrappedValue = try decoder.singleValueContainer().decode(Value?.self) }

  func encode(to encoder: Encoder) throws {
    var field = encoder.singleValueContainer()
    try field.encode(wrappedValue)
  }
}

/// The input of a call that takes none, and the answer of one that gives none.
struct Nothing: Codable, Sendable {
  init() {}
  init(from decoder: Decoder) {}

  func encode(to encoder: Encoder) throws {
    var answer = encoder.singleValueContainer()
    try answer.encodeNil()
  }
}
