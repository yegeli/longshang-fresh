#if !targetEnvironment(simulator)
#error("Never run this probe on a physical device")
#endif
import XCTest

final class WebAppUITests: XCTestCase {
    @MainActor
    func testHomeScreenInstallation() {
        continueAfterFailure = false
        // The script creates an empty simulator with this unique prefix, then opens the public URL.
        guard ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"]?.hasPrefix("LongshangPWA-") == true else {
            return XCTFail("Use verify.sh to provision a fresh test simulator.")
        }
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        guard safari.state != .notRunning else { return stop("The URL did not start Safari.") }
        if safari.state != .runningForeground { safari.activate() }

        // Only accept a real priced product control, not the title, static artwork or a login page.
        let products = safari.webViews.descendants(matching: .any).matching(
            NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "查看", "模拟价")
        )
        guard products.firstMatch.waitForExistence(timeout: 45) else {
            return stop("Safari did not expose a priced product on the public homepage. No prompt or login was accepted.")
        }
        let names = products.allElementsBoundByIndex.compactMap { element -> String? in
            let label = element.label.dropFirst(2)
            guard let end = label.firstIndex(where: { $0 == "，" || $0 == "," }) else { return nil }
            let name = String(label[..<end])
            return (4...40).contains(name.count) && !name.contains("\n") ? name : nil
        }
        guard !names.isEmpty else { return stop("The product controls did not expose names and prices.") }
        save(XCTAttachment(string: names.joined(separator: "\n")), "live-products")
        capture("01-safari")
        step("Safari exposed \(names.count) named products with prices.")
        let share = safari.buttons.matching(NSPredicate(
            format: "label IN %@ OR identifier IN %@", ["Share", "共享", "分享"], ["ShareButton", "Share", "ToolbarShareButton"]
        )).firstMatch
        guard share.waitForExistence(timeout: 8), share.isHittable else {
            return stop("The Safari Share control was unavailable.")
        }
        share.tap()
        pause(1.4)
        capture("02-share")

        let addHome = NSPredicate(format: "label IN %@ OR identifier == %@",
                                  ["Add to Home Screen", "Add to Home screen", "添加到主屏幕"],
                                  "com.apple.UIKit.activity.AddToHomeScreen")
        var action: XCUIElement?
        for attempt in 0..<5 {
            if let match = visible(addHome, in: [safari, home]) {
                action = match
                break
            }
            guard attempt < 4 else { break }
            // Only scroll the share sheet. No scan for generic Continue, permission or sign-in buttons.
            let sheet = NSPredicate(format: "label IN %@ OR identifier CONTAINS %@",
                                    ["Copy", "拷贝", "AirDrop", "Add Bookmark", "添加书签", "Add to Favorites",
                                     "添加到个人收藏", "Edit Actions…", "编辑操作…", "Add to Reading List", "添加到阅读列表"],
                                    "com.apple.UIKit.activity.")
            guard let owner = [safari, home].first(where: {
                $0.descendants(matching: .any).matching(sheet).firstMatch.exists
                    || $0.descendants(matching: .any).matching(addHome).firstMatch.exists
            }) else { break }
            let start = owner.coordinate(withNormalizedOffset: CGVector(dx: 0.51, dy: 0.85))
            let end = owner.coordinate(withNormalizedOffset: CGVector(dx: 0.51, dy: 0.38))
            start.press(forDuration: 0.10, thenDragTo: end)
            pause(1)
        }
        guard let action else { return stop("Safari's share sheet did not offer a tappable Add to Home Screen action.") }
        capture("03-add-action")
        action.tap()
        pause(1.8)
        let confirmation = NSPredicate(format: "label IN %@", ["Add", "添加"])
        guard let panel = [safari, home].first(where: {
            $0.buttons.matching(confirmation).firstMatch.exists && $0.textFields.firstMatch.exists
        }) else { return stop("The Add to Home Screen confirmation form did not appear.") }

        let toggle = panel.switches.matching(NSPredicate(
            format: "label IN %@", ["Open as Web App", "Open as Web app", "作为网页 App 打开", "作为网页App打开"]
        )).firstMatch
        if toggle.exists, toggle.value as? String == "0" {
            guard toggle.isHittable else { return stop("Open as Web App was disabled and inaccessible.") }
            toggle.tap()
            pause(0.5)
            guard toggle.value as? String == "1" else { return stop("Open as Web App could not be enabled.") }
        }
        capture("04-confirm")
        let add = panel.buttons.matching(confirmation).firstMatch
        guard add.isHittable else { return stop("Safari did not enable the Add button.") }
        add.tap()
        step("Selected Add to Home Screen and confirmed Add.")
        pause(4)
        if safari.state == .runningForeground {
            XCUIDevice.shared.press(.home)
            pause(1.5)
        }

        let icon = home.icons.matching(NSPredicate(format: "label BEGINSWITH %@", "陇上鲜集")).firstMatch
        for _ in 0..<3 {
            if icon.exists && icon.isHittable { break }
            home.swipeLeft()
            pause(1)
        }
        guard icon.exists, icon.isHittable else {
            return stop("No tappable 陇上鲜集 icon appeared on the simulator Home Screen.")
        }
        capture("05-icon")
        icon.tap()
        step("Tapped the 陇上鲜集 icon on the SpringBoard.")
        pause(10)
        capture("06-launched")
        pause(10)
        capture("07-settled")
        guard safari.state != .runningForeground else {
            return stop("The icon opened a Safari tab. Standalone launch was not verified.")
        }
        guard !(icon.exists && icon.isHittable) else {
            return stop("The Home Screen is still visible after tapping the icon.")
        }
        step("Safari is not foreground. Verify the post-launch screenshots against the live product list.")
    }

    @MainActor
    private func visible(_ predicate: NSPredicate, in apps: [XCUIApplication]) -> XCUIElement? {
        for app in apps {
            let matches = app.descendants(matching: .any).matching(predicate)
            for item in matches.allElementsBoundByIndex where item.isHittable { return item }
        }
        return nil
    }

    @MainActor
    private func capture(_ name: String) {
        save(XCTAttachment(screenshot: XCUIScreen.main.screenshot()), name)
    }

    private func save(_ attachment: XCTAttachment, _ name: String) {
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor
    private func stop(_ reason: String) {
        capture("99-stopped")
        step("Stopped. " + reason)
        XCTFail(reason)
    }

    private func step(_ message: String) { print("WEBAPP_STEP " + message) }

    private func pause(_ seconds: TimeInterval) {
        RunLoop.current.run(until: Date(timeIntervalSinceNow: seconds))
    }
}
