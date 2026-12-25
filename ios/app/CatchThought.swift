import AppIntents
import FocusKit

/// Catches a thought by voice. Focus stays closed, so that nobody is led away from what they are doing.
struct CatchThought: AppIntent {
  static let title: LocalizedStringResource = "Catch a thought"

  @Parameter(title: "Thought", requestValueDialog: "What is on your mind?")
  var thought: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let isSaved = try await catchThought(thought, own: Places.notes, drawer: Places.drawer)
    return .result(dialog: isSaved ? "Saved." : "Kept. It is added when Focus opens.")
  }
}

/// What people can say without setting anything up first.
struct Phrases: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: CatchThought(),
      phrases: [
        "Catch a thought in \(.applicationName)",
        "Add a thought to \(.applicationName)",
        "Tell \(.applicationName) something",
      ],
      shortTitle: "Catch a thought",
      systemImageName: "bubble.and.pencil")
  }
}
