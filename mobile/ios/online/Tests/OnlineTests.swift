import XCTest
import UIKit
import SafariServices
@testable import LongshangOnline

final class OnlineTests: XCTestCase {
    func testSiteConfigurationAndRouteIsolation() throws {
        let site = try XCTUnwrap(OnlineSite.configured)
        let origin = "https://" + site.host
        XCTAssertEqual(site.url(.home).absoluteString, origin + "/")
        XCTAssertEqual(site.url(.orders).absoluteString, origin + "/#/orders")
        XCTAssertEqual(site.url(.merchant).absoluteString, origin + "/admin.html")
        let login = try XCTUnwrap(URLComponents(url: site.url(.signIn), resolvingAgainstBaseURL: false))
        XCTAssertEqual(login.path, "/signin-with-chatgpt")
        XCTAssertEqual(login.queryItems, [URLQueryItem(name: "return_to", value: "/index.html#/mine")])
        for route in OnlineSite.Destination.allCases {
            let url = site.url(route)
            XCTAssertEqual(url.scheme, "https")
            XCTAssertEqual(url.host, site.host)
            XCTAssertNil(url.user)
            XCTAssertNil(url.password)
            XCTAssertNil(url.port)
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: Bundle.main.bundleURL.appendingPathComponent("web").path))
        XCTAssertNil(Bundle.main.url(forResource: "index", withExtension: "html"))
    }

    func testRejectsCredentialsPathsAndLocalAddresses() {
        XCTAssertNil(OnlineSite(host: nil))
        for domain in ["", " ", "127.0.0.1", "localhost", "store.localhost", "http://example.org",
                       "https://example.org", "user:pass@example.org", "example.org:8080", "example.org/",
                       "example.org?return_to=x", "example.org#orders", "host..org", ".test.org", "-a.test",
                       "a-.test", "foo%2eexample.org", "foo\n.example.org", String(repeating: "a", count: 64) + ".org"] {
            XCTAssertNil(OnlineSite(host: domain), domain)
        }
        XCTAssertEqual(OnlineSite(host: "shop-2.example.org")?.url(.home).absoluteString, "https://shop-2.example.org/")
    }

    func testCancelLoginRetryAndFailure() {
        var visit = StoreVisit()
        XCTAssertTrue(visit.shouldAutoOpen)
        visit.begin(.signIn)
        visit.close()
        XCTAssertEqual(visit.phase, .closed)
        XCTAssertFalse(visit.shouldAutoOpen)
        visit.initialLoad(true)
        XCTAssertEqual(visit.phase, .closed, "A late callback must not turn a cancellation into success")
        visit.begin(visit.destination)
        XCTAssertEqual(visit.destination, .signIn)
        visit.initialLoad(false)
        visit.close()
        XCTAssertEqual(visit.phase, .unavailable)
        visit.begin(visit.destination)
        visit.initialLoad(true)
        XCTAssertEqual(visit.phase, .browsing)
        visit.close()
        visit.externalOpenFailed()
        XCTAssertEqual(visit.phase, .browserFailed)
        XCTAssertFalse(visit.shouldAutoOpen)
    }

    #if targetEnvironment(simulator)
    @MainActor
    func testVisibleSafariEntryAndReopen() async throws {
        let store = try await rootController()
        let first = try await loadedBrowser(store)
        XCTAssertEqual(store.visit.destination, .home)

        // Exercise the delegate's return path without reading the page or submitting a login form.
        store.safariViewControllerDidFinish(first)
        await withCheckedContinuation { continuation in
            first.dismiss(animated: false) { continuation.resume() }
        }
        for _ in 0..<100 {
            if store.viewIfLoaded?.window != nil && store.presentedViewController == nil { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTAssertNotNil(store.viewIfLoaded?.window)
        XCTAssertEqual(store.visit.phase, .closed)
        XCTAssertNil(store.presentedViewController)
        let preview = UIGraphicsImageRenderer(bounds: store.view.bounds).image { _ in
            store.view.drawHierarchy(in: store.view.bounds, afterScreenUpdates: true)
        }
        let attachment = XCTAttachment(image: preview)
        attachment.name = "02-native-entry"
        attachment.lifetime = .keepAlways
        add(attachment)

        store.open(store.visit.destination)
        let second = try await loadedBrowser(store)
        XCTAssertFalse(first === second)
        XCTAssertEqual(store.visit.destination, .home)
    }

    private enum LaunchError: Error { case noWindow, loadFailed, timedOut }

    @MainActor
    private func rootController() async throws -> OnlineStoreController {
        for _ in 0..<150 {
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
            // A full-screen Safari presentation detaches its presenter's view
            // from the window. The scene's visible root still owns Safari.
            for window in windows where !window.isHidden {
                guard let store = window.rootViewController as? OnlineStoreController else { continue }
                if store.viewIfLoaded?.window === window || store.presentedViewController is SFSafariViewController {
                    return store
                }
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw LaunchError.noWindow
    }

    @MainActor
    private func loadedBrowser(_ store: OnlineStoreController) async throws -> SFSafariViewController {
        for _ in 0..<450 {
            if store.visit.phase == .unavailable { throw LaunchError.loadFailed }
            if store.visit.phase == .browsing,
               let browser = store.presentedViewController as? SFSafariViewController,
               browser.viewIfLoaded?.window != nil, !browser.isBeingPresented {
                return browser
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw LaunchError.timedOut
    }
    #endif
}
