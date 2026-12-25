// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "FocusKit",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [.library(name: "FocusKit", targets: ["FocusKit"])],
  targets: [
    .target(name: "FocusKit", path: "source"),
    .testTarget(name: "FocusKitTests", dependencies: ["FocusKit"], path: "tests"),
  ]
)
