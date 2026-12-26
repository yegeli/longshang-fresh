import UIKit
import WebKit

@MainActor
final class StoreViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let files = StoreFiles(root: Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true))
    private var webView: WKWebView!
    private let shareHandler = ShareHandler()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.setURLSchemeHandler(StoreSchemeHandler(files: files), forURLScheme: StoreFiles.scheme)
        shareHandler.owner = self
        configuration.userContentController.add(shareHandler, name: "longshangShare")

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safe.bottomAnchor)
        ])

        let back = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleSwipe(_:)))
        back.edges = .left
        view.addGestureRecognizer(back)
        webView.scrollView.panGestureRecognizer.require(toFail: back)
        webView.load(URLRequest(url: StoreFiles.home))
    }

    @objc private func handleSwipe(_ swipe: UIScreenEdgePanGestureRecognizer) {
        guard swipe.state == .ended else { return }
        let distance = swipe.translation(in: view).x
        if distance > min(100, view.bounds.width * 0.25) || (distance > 24 && swipe.velocity(in: view).x > 450) {
            goBack()
        }
    }

    override func accessibilityPerformEscape() -> Bool {
        goBack()
        return true
    }

    private func goBack() {
        guard presentedViewController == nil else { return }
        webView.evaluateJavaScript("window.longshangBack?.()") { [weak self] value, _ in
            guard let self, value as? Bool != true else { return }
            if self.webView.url?.path == "/admin.html" {
                self.ask("返回商城？未保存的商品修改将会丢失。") { [weak self] leave in
                    if leave { self?.webView.load(URLRequest(url: StoreFiles.home)) }
                }
            } else if value == nil && self.webView.canGoBack {
                self.webView.goBack()
            }
        }
    }

    // Use the same web view for in-app links using target="_blank", including the admin page.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else {
            decisionHandler(.cancel)
            return
        }
        if StoreFiles.isPage(url), action.request.httpMethod == "GET" {
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                webView.load(action.request)
            } else {
                decisionHandler(.allow)
            }
            return
        }
        decisionHandler(.cancel)
        guard action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
              let source = action.sourceFrame.request.url, StoreFiles.isPage(source) else { return }
        if StoreFiles.isCredit(url) {
            showCredit(url)
        } else if url.scheme == "https", let host = url.host, !host.isEmpty,
                  url.user == nil, url.password == nil, url.port == nil {
            ask("即将离开陇上鲜集，在浏览器中查看 \(host) 的资料。") { open in
                if open { UIApplication.shared.open(url) }
            }
        }
    }

    // On iOS the default WKUIDelegate file picker supports Files, Photos and camera.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard frame.isMainFrame, let url = frame.request.url, StoreFiles.isPage(url) else {
            completionHandler(false)
            return
        }
        ask(message, completion: completionHandler)
    }

    private func ask(_ message: String, completion: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard presentedViewController == nil, view.window != nil else {
            completion(false)
            return
        }
        let alert = UIAlertController(title: "陇上鲜集", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completion(false) })
        alert.addAction(UIAlertAction(title: "继续", style: .default) { _ in completion(true) })
        present(alert, animated: true)
    }

    private func showCredit(_ url: URL) {
        guard presentedViewController == nil, let file = try? files.file(for: url),
              let text = try? String(contentsOf: file.location, encoding: .utf8) else { return }
        let reader = UIViewController()
        reader.title = "素材与许可"
        let content = UITextView()
        content.isEditable = false
        content.adjustsFontForContentSizeCategory = true
        content.font = .preferredFont(forTextStyle: .body)
        content.textContainerInset = UIEdgeInsets(top: 12, left: 12, bottom: 12, right: 12)
        content.text = text
        reader.view = content
        reader.navigationItem.rightBarButtonItem = UIBarButtonItem(
            systemItem: .done, primaryAction: UIAction { [weak reader] _ in reader?.dismiss(animated: true) }
        )
        present(UINavigationController(rootViewController: reader), animated: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView.reload() == nil { webView.load(URLRequest(url: StoreFiles.home)) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        reportFailure(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportFailure(error)
    }

    private func reportFailure(_ error: Error) {
        let cause = error as NSError
        guard !(cause.domain == NSURLErrorDomain && cause.code == NSURLErrorCancelled),
              !(cause.domain == "WebKitErrorDomain" && cause.code == 102),
              presentedViewController == nil else { return }
        let alert = UIAlertController(title: "商城加载失败", message: "无法读取本机商品页面，请重新打开。", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "重新打开", style: .default) { [weak self] _ in
            self?.webView.load(URLRequest(url: StoreFiles.home))
        })
        present(alert, animated: true)
    }

    // WKUserContentController retains this handler. Its reference back to the owner must be weak.
    @MainActor
    private final class ShareHandler: NSObject, WKScriptMessageHandler {
        weak var owner: StoreViewController?

        func userContentController(_ userContentController: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            guard let owner, message.name == "longshangShare", message.webView === owner.webView,
                  message.frameInfo.isMainFrame, let url = message.frameInfo.request.url, StoreFiles.isPage(url),
                  owner.presentedViewController == nil, owner.view.window != nil,
                  let raw = message.body as? String, raw.utf8.count <= 8192 else { return }
            let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { return }
            let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = owner.view
                let frame = owner.view.safeAreaLayoutGuide.layoutFrame
                popover.sourceRect = CGRect(x: frame.midX, y: frame.maxY - 12, width: 1, height: 1)
            }
            owner.present(sheet, animated: true)
        }
    }
}
