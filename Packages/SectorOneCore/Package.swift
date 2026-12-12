// swift-tools-version:5.10
// SectorOneCore — logique métier pure (Foundation uniquement).
// Compilable et testable sur macOS, iOS et Linux, sans SwiftUI ni SwiftData.
import PackageDescription

let package = Package(
    name: "SectorOneCore",
    defaultLocalization: "fr",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [
        .library(name: "SectorOneCore", targets: ["SectorOneCore"])
    ],
    targets: [
        .target(name: "SectorOneCore"),
        .testTarget(name: "SectorOneCoreTests", dependencies: ["SectorOneCore"])
    ]
)
