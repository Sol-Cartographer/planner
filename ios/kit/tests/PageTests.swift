import Foundation
import Testing
@testable import FocusKit

/// The page in a real web view, without a window.
@MainActor
struct PageTests {
  @Test func `nothing takes the page away`() async throws {
    let room = try Room()
    try room.write("index.html")
    try room.write("other.html")
    let page = Page(room.at("index.html"), bridge: Bridge(), teller: Teller())
    page.load()
    await page.settle()
    #expect(page.view.url?.lastPathComponent == "index.html")
    page.view.loadFileURL(room.at("other.html"), allowingReadAccessTo: room.url)
    await page.settle()
    #expect(page.view.url?.lastPathComponent == "index.html")
  }
}

extension Page {
  /// Waits until the web view has shown what it was asked for, or turned it down.
  fileprivate func settle() async {
    while view.isLoading { try? await Task.sleep(for: .milliseconds(10)) }
  }
}
