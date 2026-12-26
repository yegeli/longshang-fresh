import Foundation

/// Only the two packaged pages may become documents in the privileged web view.
struct StoreFiles: Sendable {
    static let scheme = "longshang"
    static let origin = "store"
    static let home = URL(string: "longshang://store/index.html")!

    private let root: URL
    private static let mimeTypes = [
        "html": "text/html", "js": "text/javascript", "css": "text/css",
        "json": "application/json", "webmanifest": "application/manifest+json",
        "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
        "gif": "image/gif", "svg": "image/svg+xml", "webp": "image/webp",
        "avif": "image/avif", "ico": "image/x-icon", "woff": "font/woff",
        "woff2": "font/woff2", "mp4": "video/mp4", "webm": "video/webm"
    ]

    init(root: URL) {
        self.root = root.standardizedFileURL.resolvingSymlinksInPath()
    }

    static func isLocal(_ url: URL) -> Bool {
        url.scheme == scheme && url.host == origin && url.port == nil
            && url.user == nil && url.password == nil
    }

    static func isPage(_ url: URL) -> Bool {
        isLocal(url) && ["/", "/index.html", "/admin.html"].contains(url.path)
    }

    static func isCredit(_ url: URL) -> Bool {
        isLocal(url) && url.deletingLastPathComponent().path == "/assets"
            && url.pathExtension == "json"
    }

    func file(for url: URL) throws -> (location: URL, type: String) {
        guard Self.isLocal(url), let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let decoded = components.percentEncodedPath.removingPercentEncoding,
              decoded.hasPrefix("/"), !decoded.contains("\\"), !decoded.contains("\0") else {
            throw URLError(.badURL)
        }

        let path = decoded == "/" ? "/index.html" : decoded
        let parts = path.dropFirst().split(separator: "/", omittingEmptySubsequences: false)
        guard !parts.contains(where: { $0.isEmpty || $0.hasPrefix(".") }) else {
            throw URLError(.noPermissionsToReadFile)
        }

        let target = root.appendingPathComponent(String(path.dropFirst()))
            .standardizedFileURL.resolvingSymlinksInPath()
        guard target.path.hasPrefix(root.path + "/"),
              let type = Self.mimeTypes[target.pathExtension.lowercased()],
              type != "text/html" || Self.isPage(url) else {
            throw URLError(.noPermissionsToReadFile)
        }
        return (target, type)
    }
}
