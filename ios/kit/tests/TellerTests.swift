import JavaScriptCore
import Testing
@testable import FocusKit

@MainActor
struct TellerTests {
  private let teller = Teller()
  private let page = PretendPage()

  init() { teller.run = page.run }

  @Test func `news is told as a call that the page listens for`() {
    #expect(Teller.script(.front) == #"window.focusFromPhone({"name":"front"})"#)
  }

  @Test func `a thought may hold any character`() throws {
    let thought = "\"'`\\ ${x} </script> \n\r\u{2028}\u{0} é 👩‍👩‍👧"
    let page = try #require(JSContext())
    page.evaluateScript("var heard, window = { focusFromPhone(news) { heard = news } }")
    page.evaluateScript(Teller.script(.opened(thought)))
    #expect(page.evaluateScript("heard.url")?.toString() == thought)
  }

  @Test func `nothing is told before the page has loaded, and then all of it in the order it came`() async {
    teller.tell(.opened("focus://open"))
    teller.tell(.pressed)
    await page.settle()
    #expect(page.heard == [])
    teller.pageHasLoaded()
    await page.settle()
    #expect(page.heard == ["opened", "pressed"])
  }

  @Test func `news waits while iOS has ended the page, until it has loaded again`() async {
    teller.pageHasLoaded()
    teller.pageIsGone()
    teller.tell(.pressed)
    await page.settle()
    #expect(page.heard == [])
    teller.pageHasLoaded()
    await page.settle()
    #expect(page.heard == ["pressed"])
  }

  @Test func `news that found no page is told again once there is one`() async {
    teller.pageHasLoaded()
    page.isThere = false
    teller.tell(.opened("focus://open?capture=Call%20Sam"))
    await page.settle()
    page.isThere = true
    teller.pageHasLoaded()
    await page.settle()
    #expect(page.heard == ["opened"])
  }

  @Test func `back on the screen, the page first hears what changed, then that it is back, then the rest`() async {
    teller.pageHasLoaded()
    teller.leave()
    teller.tell(.pressed)
    teller.comeBack(changed: ["plan.md"])
    await page.settle()
    #expect(page.heard == ["filesChanged", "front", "pressed"])
  }

  @Test func `when nothing changed, the page only hears that it is back`() async {
    teller.pageHasLoaded()
    teller.leave()
    teller.comeBack(changed: [])
    await page.settle()
    #expect(page.heard == ["front"])
  }
}
