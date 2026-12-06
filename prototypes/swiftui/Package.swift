// swift-tools-version: 5.9
import PackageDescription

let package = Package(
  name: "EffectRichText",
  platforms: [.iOS(.v17), .macOS(.v14)],
  products: [
    .library(name: "EffectRichText", targets: ["EffectRichText"]),
    .library(name: "EffectRichTextUI", targets: ["EffectRichTextUI"])
  ],
  targets: [
    // Foundation only: document JSON, the schema manifest, roles, AttributedString building. Builds on Linux.
    .target(name: "EffectRichText"),
    // SwiftUI views over EffectRichText. Compiles to nothing where SwiftUI is missing.
    .target(name: "EffectRichTextUI", dependencies: ["EffectRichText", "EffectRichTextFixtures"]),
    // The manifest and document written by manifest/emit.ts.
    .target(name: "EffectRichTextFixtures", resources: [.copy("Resources")]),
    // Renders the fixture document to a PNG on macOS.
    .executableTarget(name: "RenderSnapshot", dependencies: ["EffectRichText", "EffectRichTextUI", "EffectRichTextFixtures"]),
    .testTarget(name: "EffectRichTextTests", dependencies: ["EffectRichText", "EffectRichTextFixtures"])
  ]
)
