#if !targetEnvironment(simulator)
#error("Only the test simulator is supported")
#endif
import UIKit

// Xcode requires a test target application. The test never launches this host.
@main
final class TestHost: UIResponder, UIApplicationDelegate {}
