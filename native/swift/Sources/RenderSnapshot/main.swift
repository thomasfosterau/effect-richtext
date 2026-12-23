// Renders the fixture document to a PNG: `swift run RenderSnapshot out.png` (macOS).
#if canImport(SwiftUI) && os(macOS)
import AppKit
import EffectRichText
import EffectRichTextFixtures
import EffectRichTextUI
import Foundation
import SwiftUI

MainActor.assumeIsolated {
  let schema = try! DocumentSchema(json: Fixtures.data("manifest"))
  let doc = try! JSONDecoder().decode(NodeJSON.self, from: Fixtures.data("doc"))
  var renderer = DocumentRenderer(schema: schema)
  let noteLink: (Attrs) -> Attrs = { attrs in
    let id = attrs["noteId"]?.stringValue ?? ""
    return ["href": .string("https://example.com/notes/" + id)]
  }
  renderer.roles.projections[.link] = ["note_link": noteLink]
  let view = RichTextView(doc: doc, renderer: renderer)
    .padding(24)
    .frame(width: 560)
    .background(Color.white)
    .environment(\.colorScheme, .light)
    .environment(\.scrollsCodeBlocks, false)
  let image = ImageRenderer(content: view)
  image.scale = 2
  guard let tiff = image.nsImage?.tiffRepresentation,
        let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
  else { fatalError("rendering failed") }
  let path = CommandLine.arguments.dropFirst().first ?? "snapshot.png"
  try! png.write(to: URL(fileURLWithPath: path))
  print("wrote \(path)")
}
#else
print("Snapshots need SwiftUI on macOS.")
#endif
