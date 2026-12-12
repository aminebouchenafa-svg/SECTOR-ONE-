// swift-tools-version:5.9
// Paquet de TEST du module métier (pur Foundation) : `swift test` sur macOS ou Linux.
// Les sources sont celles de l'application (SectorOne.swiftpm/Core), sans duplication.
import PackageDescription

let package = Package(
    name: "SectorOneCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "SectorOneCore", targets: ["SectorOneCore"])],
    targets: [
        .target(name: "SectorOneCore", path: "SectorOne.swiftpm/Core"),
        .testTarget(name: "SectorOneCoreTests", dependencies: ["SectorOneCore"], path: "Tests/SectorOneCoreTests")
    ]
)
