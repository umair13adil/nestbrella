// swift-tools-version:5.9
import PackageDescription

// The compiler enforces the privacy gate from docs/architecture.md:
// NestCircle has no dependencies, so it cannot see private data.
let package = Package(
    name: "NestbrellaCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "NestbrellaCore", targets: ["NestVault", "NestEngine", "NestCircle", "NestShare"]),
    ],
    targets: [
        .target(name: "NestVault"),
        .target(name: "NestEngine", dependencies: ["NestVault"]),
        .target(name: "NestCircle"),
        .target(name: "NestShare", dependencies: ["NestVault", "NestEngine", "NestCircle"]),
        .testTarget(name: "CoreTests", dependencies: ["NestVault", "NestEngine", "NestCircle", "NestShare"]),
    ]
)
