import Foundation

/// The application accepts one build-time host, never an address from a deep link.
struct OnlineSite: Equatable {
    let host: String

    init?(host: String?) {
        guard let host, host.utf8.count <= 253 else { return nil }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        let letters = Set("abcdefghijklmnopqrstuvwxyz".utf8)
        let allowed = letters.union("0123456789-".utf8)
        guard labels.count >= 2, let suffix = labels.last, suffix.count >= 2,
              suffix.utf8.allSatisfy(letters.contains), suffix != "localhost",
              labels.allSatisfy({ label in
                  (1...63).contains(label.utf8.count) && label.first != "-" && label.last != "-"
                      && label.utf8.allSatisfy(allowed.contains)
              }) else { return nil }
        self.host = host
    }

    static var configured: Self? {
        OnlineSite(host: Bundle.main.object(forInfoDictionaryKey: "LongshangSiteHost") as? String)
    }

    func url(_ destination: Destination) -> URL {
        // DNS validation and the closed route list exclude credentials, alternate schemes and open redirects.
        URL(string: "https://" + host + destination.path)!
    }

    enum Destination: CaseIterable {
        case home, orders, merchant, signIn

        fileprivate var path: String {
            switch self {
            case .home: return "/"
            case .orders: return "/#/orders"
            case .merchant: return "/admin.html"
            case .signIn: return "/signin-with-chatgpt?return_to=%2Findex.html%23%2Fmine"
            }
        }

        var title: String {
            switch self {
            case .home: return "商城"
            case .orders: return "我的订单"
            case .merchant: return "商家后台"
            case .signIn: return "登录"
            }
        }
    }
}

/// Browser callbacks report only an initial load and dismissal. Neither proves identity or access.
struct StoreVisit {
    enum Phase { case ready, opening, browsing, closed, unavailable, browserFailed }
    private(set) var destination: OnlineSite.Destination = .home
    private(set) var phase: Phase = .ready

    var shouldAutoOpen: Bool { phase == .ready }

    mutating func begin(_ route: OnlineSite.Destination) {
        destination = route
        phase = .opening
    }

    mutating func initialLoad(_ succeeded: Bool) {
        guard phase == .opening else { return }
        phase = succeeded ? .browsing : .unavailable
    }

    mutating func close() {
        if phase == .opening || phase == .browsing { phase = .closed }
    }

    mutating func externalOpenFailed() { phase = .browserFailed }
}
