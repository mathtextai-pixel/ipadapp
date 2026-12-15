import UIKit
import WebKit

enum WebRole {
    case main    // the iPad screen: full app
    case board   // the external display: page only
}

final class WebViewController: UIViewController {

    /// The web app this shell shows. Updates pushed to GitHub appear here
    /// the next time the app starts, with no reinstall.
    static let appURL = URL(string: "https://mathtextai-pixel.github.io/ipadapp/")!

    let role: WebRole
    private var webView: WKWebView!
    private var triedCache = false
    private var boardRegistration: Any?   // kept alive so iPadOS keeps offering us the board

    init(role: WebRole) {
        self.role = role
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not used")
    }

    private var pageURL: URL {
        switch role {
        case .main: return Self.appURL
        case .board: return URL(string: Self.appURL.absoluteString + "?board=1")!
        }
    }

    // MARK: - View

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true                 // live camera inside the page
        config.mediaTypesRequiringUserActionForPlayback = []
        let bridge = MessageBridge(owner: self)
        config.userContentController.add(bridge, name: "boardLink")
        config.userContentController.add(bridge, name: "saveImage")

        let web = WKWebView(frame: .zero, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.isOpaque = true
        web.backgroundColor = .black
        web.scrollView.backgroundColor = .black
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        if #available(iOS 16.4, *) {
            web.isInspectable = true    // lets Safari on the Mac inspect it, for troubleshooting
        }
        webView = web
        view = web
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        requestBoard()
    }

    /// From iPadOS 27 the system only hands an external display to apps that
    /// ask for it. Earlier versions offer it automatically.
    private func requestBoard() {
        guard role == .main, boardRegistration == nil else { return }
        if #available(iOS 27.0, *) {
            let config = UISceneConfiguration(name: "Board", sessionRole: .windowExternalDisplayNonInteractive)
            config.delegateClass = BoardSceneDelegate.self
            let accessory = UISceneAccessory.externalNonInteractive(sceneConfiguration: config)
            boardRegistration = registerSceneAccessory(accessory)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        LinkHub.shared.register(self)
        load(cachePolicy: .useProtocolCachePolicy)
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    // A first swipe up from the bottom edge only reveals the home bar, so
    // writing near the bottom of a page does not throw you out of the app.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .bottom }

    private func load(cachePolicy: URLRequest.CachePolicy) {
        webView.load(URLRequest(url: pageURL, cachePolicy: cachePolicy, timeoutInterval: 20))
    }

    // MARK: - Messages

    /// Hand a message from the other web view to this one's page.
    func deliver(_ json: String) {
        webView.callAsyncJavaScript(
            "if (window.__boardLink) { window.__boardLink(message); }",
            arguments: ["message": json],
            in: nil,
            in: .page,
            completionHandler: { _ in })
    }

    fileprivate func handle(_ message: WKScriptMessage) {
        switch message.name {
        case "boardLink":
            if let json = message.body as? String {
                LinkHub.shared.relay(json, from: self)
            }
        case "saveImage":
            if let body = message.body as? [String: Any],
               let name = body["name"] as? String,
               let base64 = body["data"] as? String,
               let data = Data(base64Encoded: base64) {
                shareImage(data, named: name)
            }
        default:
            break
        }
    }

    /// Save: show the iPad's share sheet (Save Image, Save to Files, AirDrop...).
    private func shareImage(_ data: Data, named name: String) {
        let safeName = name.replacingOccurrences(of: "/", with: "-")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(safeName)
        do {
            try data.write(to: url, options: .atomic)
        } catch {
            return
        }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
        present(sheet, animated: true)
    }

    private func showOffline() {
        let html = """
        <html><body style="background:#141414;color:#eee;font:20px -apple-system;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center">
        <div>BoardCam could not load.<br><span style="color:#999;font-size:16px">Check the Wi-Fi. Trying again in a few seconds.</span></div>
        </body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            self?.triedCache = false
            self?.load(cachePolicy: .useProtocolCachePolicy)
        }
    }
}

// MARK: - Page loading

extension WebViewController: WKNavigationDelegate {

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // No network: fall back to the copy saved from the last successful load.
        if !triedCache {
            triedCache = true
            load(cachePolicy: .returnCacheDataElseLoad)
        } else if role == .main {
            showOffline()
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iPadOS reclaimed the page's memory: bring it back. Pages are stored on the iPad.
        load(cachePolicy: .useProtocolCachePolicy)
    }
}

// MARK: - Things a web page asks the app for

extension WebViewController: WKUIDelegate {

    /// Camera: allow our own page without asking again on every launch.
    func webView(_ webView: WKWebView,
                 requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == Self.appURL.host ? .grant : .deny)
    }

    /// confirm("...") in the page, e.g. "Remove this slide?"
    func webView(_ webView: WKWebView,
                 runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    /// alert("...") in the page
    func webView(_ webView: WKWebView,
                 runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }
}

// MARK: - Bridge

/// WKUserContentController keeps a strong reference to its handlers, so the
/// web view holds this small object rather than the view controller itself.
private final class MessageBridge: NSObject, WKScriptMessageHandler {
    weak var owner: WebViewController?

    init(owner: WebViewController) {
        self.owner = owner
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        owner?.handle(message)
    }
}
