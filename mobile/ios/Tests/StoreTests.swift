import XCTest
import WebKit
import UIKit
@testable import LongshangFresh

final class StoreTests: XCTestCase {
    func testPackagedFilesAndNavigationPolicy() throws {
        let root = Bundle.main.bundleURL.appendingPathComponent("web", isDirectory: true)
        let files = StoreFiles(root: root)
        for path in ["/", "/index.html#/home", "/admin.html?v=2#/orders"] {
            let url = try XCTUnwrap(URL(string: "longshang://store" + path))
            XCTAssertTrue(StoreFiles.isPage(url))
            let file = try files.file(for: url)
            XCTAssertEqual(file.type, "text/html")
            XCTAssertTrue(FileManager.default.fileExists(atPath: file.location.path))
        }
        for path in ["https://store/index.html", "longshang://store.other/index.html",
                     "longshang://user@store/index.html", "longshang://store:80/admin.html",
                     "file:///index.html", "longshang://store/another.html",
                     "longshang://store/.env", "longshang://store/assets/%2E%2E%2Fapp.js"] {
            let url = try XCTUnwrap(URL(string: path))
            XCTAssertFalse(StoreFiles.isPage(url))
            XCTAssertThrowsError(try files.file(for: url))
        }
        let photo = try files.file(for: XCTUnwrap(URL(string: "longshang://store/assets/millet.webp?cache=1")))
        XCTAssertEqual(photo.type, "image/webp")
        XCTAssertTrue(FileManager.default.fileExists(atPath: photo.location.path))
    }

    #if targetEnvironment(simulator)
    @MainActor
    func testOfflineShoppingJourney() async throws {
        // This code lives in the separate XCTest bundle, never inside a distributed app.
        let controller = try await storeController()
        let web = try XCTUnwrap(controller.view.subviews.compactMap { $0 as? WKWebView }.first)
        try await wait(web, """
            document.title.includes('陇上鲜集') && document.querySelector('#tabbar [data-route="specialties"]') &&
            Array.from(document.images).some(image => image.naturalWidth > 0)
            """)
        let fresh = try await value(web, """
            ['longshang-demo-orders-v1','longshang-demo-cart-v1'].every(key =>
                !JSON.parse(localStorage.getItem(key) || '[]').length)
            """)
        guard fresh == true else { throw Failure("请在临时空白模拟器上运行，避免改动已有订单与购物车") }
        try await snapshot(web, name: "01-home")
        try await checkMediaStorage(web)

        try await tap(web, "#tabbar [data-route='specialties']")
        try await wait(web, """
            (() => {
                const photos = Array.from(document.querySelectorAll('.specialties-page .catalog-grid .catalog-card img'));
                photos.forEach(photo => { if (photo.loading === 'lazy') photo.loading = 'eager'; });
                return photos.length > 6 && photos.every(photo => photo.complete && photo.naturalWidth > 0);
            })()
            """)
        try await tap(web, "[data-action='x-category'][data-category='grain']")
        let millet = "[data-action='view-product'][data-product='millet']"
        try await wait(web, "document.querySelector('[data-category=grain][aria-pressed=true]') != null")
        try await snapshot(web, name: "02-grains")
        try await tap(web, millet)
        try await wait(web, """
            location.hash.includes('/product/millet') && document.body.innerText.includes('会宁黄小米') &&
            Array.from(document.images).some(image => image.src.includes('millet.webp') && image.naturalWidth > 0)
            """)
        try await snapshot(web, name: "03-product")

        // The VoiceOver escape action and the native left-edge gesture share the same back path.
        XCTAssertTrue(controller.accessibilityPerformEscape())
        try await wait(web, "location.hash.includes('/specialties') && document.querySelector('[data-category=grain][aria-pressed=true]')")
        try await tap(web, millet)
        try await tap(web, "[data-action='variant'][data-variant='family']")
        try await tap(web, "[data-action='x-favorite'][data-product='millet']")
        try await wait(web, "JSON.parse(localStorage.getItem('longshang-demo-library-v1')).favorites.includes('millet')")
        try await tap(web, "[data-action='x-add-cart']")
        try await tap(web, "#app [data-action='navigate'][data-route='cart']")
        let cart = """
            location.hash.includes('/cart') && document.querySelector('[data-action=x-cart-checkout]:enabled') &&
            document.body.innerText.includes('会宁黄小米') &&
            JSON.parse(localStorage.getItem('longshang-demo-cart-v1')).some(
                row => row.productId === 'millet' && row.variant === 'family' && row.quantity === 1)
            """
        try await wait(web, cart)
        try await reload(web, expecting: cart)
        try await snapshot(web, name: "04-cart")

        try await tap(web, "[data-action='x-cart-checkout']")
        try await wait(web, "document.body.innerText.includes('会宁黄小米') && document.querySelector('[data-action=x-cart-submit]:enabled')")
        try await snapshot(web, name: "05-checkout")
        try await tap(web, "[data-action='x-cart-submit']")
        let savedOrder = """
            location.hash.startsWith('#/order/DEMO-') && document.body.innerText.includes('会宁黄小米') &&
            JSON.parse(localStorage.getItem('longshang-demo-orders-v1')).length === 1 &&
            JSON.parse(localStorage.getItem('longshang-demo-cart-v1') || '[]').length === 0
            """
        try await wait(web, savedOrder)
        try await reload(web, expecting: savedOrder)
        try await snapshot(web, name: "06-order")

        // Reopen the item from the order, then use the actual storefront share control.
        try await tap(web, millet)
        try await tap(web, "[data-action='share-product']")
        for _ in 0..<40 {
            if let sheet = controller.presentedViewController, !sheet.isBeingPresented { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTAssertTrue(controller.presentedViewController is UIActivityViewController)
        controller.dismiss(animated: false)
    }

    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ reason: String) { errorDescription = reason }
    }

    @MainActor
    private func storeController() async throws -> StoreViewController {
        for _ in 0..<100 {
            let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
            if let controller = windows.compactMap({ $0.rootViewController as? StoreViewController }).first,
               controller.viewIfLoaded?.window != nil {
                return controller
            }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        throw Failure("未找到商城主窗口")
    }

    // Keep the test host on the same completion-handler WebKit API as the app.
    // Xcode 16.4's async JS overlay links a dylib unavailable in its iOS 18.5 runtime.
    @MainActor
    private func evaluate(_ web: WKWebView, _ script: String) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            web.evaluateJavaScript(script) { value, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: value as? String ?? "")
                }
            }
        }
    }

    @MainActor
    private func value(_ web: WKWebView, _ expression: String) async throws -> Bool {
        let result = try await evaluate(web, "String(Boolean(\(expression)))")
        return result == "true"
    }

    @MainActor
    private func wait(_ web: WKWebView, _ expression: String) async throws {
        for _ in 0..<150 {
            if (try? await value(web, expression)) == true { return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        let diagnostic = try? await evaluate(web, "location.href + ' ' + document.body.innerText.slice(0,600)")
        try? await snapshot(web, name: "failure")
        throw Failure("等待条件失败 \(expression) — \(diagnostic ?? "未读到页面")")
    }

    @MainActor
    private func tap(_ web: WKWebView, _ selector: String) async throws {
        let encoded = String(decoding: try JSONEncoder().encode(selector), as: UTF8.self)
        try await wait(web, """
            (() => {
                const target = [...document.querySelectorAll(\(encoded))].find(node =>
                    !node.disabled && node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
                if (!target) return false;
                target.scrollIntoView({block: 'center'});
                target.click();
                return true;
            })()
            """)
    }

    @MainActor
    private func checkMediaStorage(_ web: WKWebView) async throws {
        // Use an isolated database, leaving the merchant's own media untouched.
        let script = """
            const request = task => new Promise((resolve, reject) => {
                task.onsuccess = () => resolve(task.result);
                task.onerror = () => reject(task.error);
            });
            const name = 'lsf-media-test-' + crypto.randomUUID();
            const open = indexedDB.open(name, 1);
            open.onupgradeneeded = () => open.result.createObjectStore('files');
            const db = await request(open);
            const sample = new Blob([new Uint8Array([42, 86, 23])], {type: 'application/octet-stream'});
            await request(db.transaction('files', 'readwrite').objectStore('files').put(sample, 'sample'));
            const copy = await request(db.transaction('files').objectStore('files').get('sample'));
            db.close();
            await request(indexedDB.deleteDatabase(name));
            return copy.size === 3 && new Uint8Array(await copy.arrayBuffer())[1] === 86;
            """
        _ = try await evaluate(web, """
            window.mediaProbe = { done: false };
            (async () => {
                \(script)
            })().then(
                result => { window.mediaProbe = { done: true, stored: result }; },
                error => { window.mediaProbe = { done: true, error: String(error) }; }
            );
            'started'
            """)
        try await wait(web, "window.mediaProbe.done")
        let stored = try await value(web, "window.mediaProbe.stored === true")
        XCTAssertTrue(stored, "无法读取已保存的二进制素材")
    }

    @MainActor
    private func reload(_ web: WKWebView, expecting expression: String) async throws {
        _ = try await value(web, "window.beforeReload = true")
        _ = web.reload()
        try await wait(web, "!window.beforeReload && (\(expression))")
    }

    @MainActor
    private func snapshot(_ web: WKWebView, name: String) async throws {
        try await Task.sleep(nanoseconds: 450_000_000)
        let image: UIImage = try await withCheckedThrowingContinuation { continuation in
            web.takeSnapshot(with: nil) { image, error in
                if let image {
                    continuation.resume(returning: image)
                } else {
                    continuation.resume(throwing: error ?? Failure("未能生成 WebKit 截图"))
                }
            }
        }
        let attachment = XCTAttachment(image: image)
        attachment.lifetime = .keepAlways
        attachment.name = name
        add(attachment)
        let fits = try await value(web, """
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            document.querySelector('#app').scrollWidth <= document.querySelector('#app').clientWidth + 1
            """)
        XCTAssertTrue(fits, "出现横向溢出：\(name)")
    }
    #endif
}
