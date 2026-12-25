import WebKit

/// The page in its web view.
@MainActor
final class Page: NSObject, WKNavigationDelegate {
  let view: WKWebView
  private let index: URL
  private let teller: Teller

  /// `index` is the page's `index.html`.
  init(_ index: URL, bridge: Bridge, teller: Teller) {
    let configuration = WKWebViewConfiguration()
    configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "focus")
    view = WKWebView(frame: .zero, configuration: configuration)
    self.index = index
    self.teller = teller
    super.init()
    view.navigationDelegate = self
    teller.pageIsGone()
    teller.run = { [weak self] script in await self?.run(script) ?? false }
  }

  func load() {
    view.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
  }

  /// Only the page itself is ever shown. A link to anywhere else would take it away, and nothing here leads back.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    action.request.url?.path == index.path ? .allow : .cancel
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    teller.pageHasLoaded()
  }

  /// iOS ends the page when it needs the memory, mostly while the app is away.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    teller.pageIsGone()
    load()
  }

  /// False when the page is gone. One that only stumbles over the script is still there.
  private func run(_ script: String) async -> Bool {
    do { _ = try await view.callAsyncJavaScript(script, contentWorld: .page) } catch {
      return (error as? WKError)?.code == .javaScriptExceptionOccurred
    }
    return true
  }
}
