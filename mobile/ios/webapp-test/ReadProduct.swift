// Runs on the CI Mac. A standalone Web App need not expose its process to the XCTest runner.
import Foundation
import Vision

func readProduct(_ path: String, candidates: [String]) throws -> String? {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = true
    request.usesCPUOnly = true
    let handler = VNImageRequestHandler(url: URL(fileURLWithPath: path), options: [:])
    try handler.perform([request])
    let words = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let lines = words.map { $0.filter { !$0.isWhitespace } }
    return candidates.first { name in lines.contains { $0.contains(name) } }
}

let arguments = Array(CommandLine.arguments.dropFirst())
guard arguments.count > 1 else { exit(2) }
let candidates = try String(contentsOfFile: arguments[0], encoding: .utf8)
    .split(whereSeparator: \.isNewline).map(String.init).filter { $0.count >= 4 }
for screenshot in arguments.dropFirst() {
    if let product = try readProduct(screenshot, candidates: candidates) {
        print("Standalone screen matched a product from Safari's live catalogue: \(product) (\(URL(fileURLWithPath: screenshot).lastPathComponent)).")
        exit(0)
    }
}
print("No full product name from the live Safari catalogue could be read on the post-launch screen.")
exit(1)
