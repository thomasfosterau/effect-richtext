// swift-tools-version: 5.9
// The Swift package of effect-richtext's native renderers: see native/swift/README.md.
import PackageDescription

let package = Package(
  name: "EffectRichText",
  platforms: [.iOS(.v17), .macOS(.v14)],
  products: [
    .library(name: "EffectRichText", targets: ["EffectRichText"]),
    .library(name: "EffectRichTextUI", targets: ["EffectRichTextUI"])
  ],
  targets: [
    // Foundation only: the document model and steps, the schema manifest, roles, AttributedString building.
    // Builds on Linux.
    .target(name: "EffectRichText", path: "native/swift/Sources/EffectRichText"),
    // SwiftUI and TextKit views over EffectRichText. Compiles to nothing where SwiftUI is missing.
    .target(
      name: "EffectRichTextUI",
      dependencies: ["EffectRichText"],
      path: "native/swift/Sources/EffectRichTextUI"
    ),
    // The manifest and sample document written by native/swift/Scripts/emit.ts.
    .target(
      name: "EffectRichTextFixtures",
      path: "native/swift/Sources/EffectRichTextFixtures",
      resources: [.copy("Resources")]
    ),
    // Renders the fixture document to a PNG on macOS.
    .executableTarget(
      name: "RenderSnapshot",
      dependencies: ["EffectRichText", "EffectRichTextUI", "EffectRichTextFixtures"],
      path: "native/swift/Sources/RenderSnapshot"
    ),
    .testTarget(
      name: "EffectRichTextTests",
      dependencies: ["EffectRichText", "EffectRichTextFixtures"],
      path: "native/swift/Tests/EffectRichTextTests",
      resources: [.copy("Resources")]
    )
  ]
)
