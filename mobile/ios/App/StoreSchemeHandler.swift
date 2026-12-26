import WebKit

/// Fixed origin across app updates, without a loopback server or file-system access from JS.
@MainActor
final class StoreSchemeHandler: NSObject, WKURLSchemeHandler {
    private let files: StoreFiles
    private var requests: [ObjectIdentifier: Task<Void, Never>] = [:]

    init(files: StoreFiles) {
        self.files = files
    }

    private static let policy = [
        "default-src 'none'",
        "script-src 'self' longshang://store",
        "style-src 'self' longshang://store 'unsafe-inline'",
        "img-src 'self' longshang://store data: blob:",
        "media-src 'self' longshang://store data: blob:",
        "font-src 'self' longshang://store data:",
        "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
    ].joined(separator: "; ")

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url, urlSchemeTask.request.httpMethod == "GET" else {
            urlSchemeTask.didFailWithError(URLError(.unsupportedURL))
            return
        }

        let key = ObjectIdentifier(urlSchemeTask)
        requests[key] = Task { [weak self, files] in
            let result = await Task.detached(priority: .userInitiated) {
                let file = try files.file(for: url)
                let body = try Data(contentsOf: file.location, options: .mappedIfSafe)
                return (data: body, mimeType: file.type)
            }.result
            // WebKit forbids delivering callbacks once stop() has cancelled a task.
            guard !Task.isCancelled, self?.requests.removeValue(forKey: key) != nil else { return }
            switch result {
            case .failure(let error):
                urlSchemeTask.didFailWithError(error)
            case .success(let resource):
                let headers = [
                    "Content-Type": resource.mimeType,
                    "Content-Length": String(resource.data.count),
                    "Content-Security-Policy": Self.policy,
                    "Cache-Control": "no-store",
                    "X-Content-Type-Options": "nosniff"
                ]
                guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                                     headerFields: headers) else {
                    urlSchemeTask.didFailWithError(URLError(.badServerResponse))
                    return
                }
                urlSchemeTask.didReceive(response)
                urlSchemeTask.didReceive(resource.data)
                urlSchemeTask.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        requests.removeValue(forKey: ObjectIdentifier(urlSchemeTask))?.cancel()
    }
}
