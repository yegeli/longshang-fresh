import UIKit
import SwiftUI
import SafariServices

@MainActor
final class OnlineStoreController: UIViewController, SFSafariViewControllerDelegate {
    private let site = OnlineSite.configured
    private var landing: UIHostingController<LandingView>?
    private weak var active: SFSafariViewController?
    private(set) var visit = StoreVisit() {
        didSet { landing?.rootView = landingView() }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let child = UIHostingController(rootView: landingView())
        addChild(child)
        child.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(child.view)
        NSLayoutConstraint.activate([
            child.view.topAnchor.constraint(equalTo: view.topAnchor),
            child.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            child.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            child.view.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        child.didMove(toParent: self)
        landing = child
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if visit.shouldAutoOpen { open(.home) }
    }

    private func landingView() -> LandingView {
        LandingView(site: site, visit: visit) { [weak self] action in
            guard let self, self.presentedViewController == nil else { return }
            switch action {
            case .destination(let route): self.open(route)
            case .browser: self.openBrowser(self.visit.destination)
            case .copyAddress: self.copyAddress()
            case .installation: self.installationHelp()
            }
        }
    }

    // Safari owns navigation, cookies, sign-in and uploads. There is no script bridge or local shop.
    func open(_ route: OnlineSite.Destination) {
        guard let site, presentedViewController == nil, view.window != nil else { return }
        let browser = SFSafariViewController(url: site.url(route))
        browser.preferredControlTintColor = UIColor(red: 0.10, green: 0.31, blue: 0.22, alpha: 1)
        browser.delegate = self
        active = browser
        visit.begin(route)
        present(browser, animated: true)
    }

    func safariViewController(_ controller: SFSafariViewController, didCompleteInitialLoad success: Bool) {
        guard controller === active, !controller.isBeingDismissed else { return }
        visit.initialLoad(success)
        if !success {
            active = nil
            if let transition = controller.transitionCoordinator,
               transition.animate(alongsideTransition: nil, completion: { _ in controller.dismiss(animated: true) }) {
                return
            }
            controller.dismiss(animated: true)
        }
    }

    func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        guard controller === active else { return }
        active = nil
        visit.close()
    }

    private func openBrowser(_ route: OnlineSite.Destination) {
        guard let site else { return }
        UIApplication.shared.open(site.url(route)) { [weak self] opened in
            if !opened { self?.visit.externalOpenFailed() }
        }
    }

    private func copyAddress() {
        guard let site else { return }
        UIPasteboard.general.url = site.url(.home)
        let notice = UIAlertController(title: "已复制商城地址", message: site.host, preferredStyle: .alert)
        notice.addAction(UIAlertAction(title: "好", style: .default))
        present(notice, animated: true)
    }

    private func installationHelp() {
        let guide = UIAlertController(
            title: "添加网页版到主屏幕",
            message: "在 Safari 打开商城首页，点“分享”，选择“添加到主屏幕”，再点“添加”。如果默认浏览器不是 Safari，可以复制商城地址，在 Safari 中粘贴打开。网页版可能需要重新登录。",
            preferredStyle: .alert
        )
        guide.addAction(UIAlertAction(title: "在浏览器打开首页", style: .default) { [weak self] _ in
            self?.openBrowser(.home)
        })
        guide.addAction(UIAlertAction(title: "复制商城地址", style: .default) { [weak self] _ in
            if let site = self?.site { UIPasteboard.general.url = site.url(.home) }
        })
        guide.addAction(UIAlertAction(title: "关闭", style: .cancel))
        present(guide, animated: true)
    }
}
