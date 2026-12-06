#if canImport(SwiftUI)
import EffectRichText
import EffectRichTextFixtures
import SwiftUI

/// A read-only view of an effect-richtext document. Blocks are SwiftUI views; each textblock's inline
/// content is one `Text` over an `AttributedString`, so selection works within a block.
public struct RichTextView: View {
  let doc: DocNode
  let renderer: DocumentRenderer

  public init(doc: DocNode, renderer: DocumentRenderer) {
    self.doc = doc
    self.renderer = renderer.withSwiftUIStyles()
  }

  public var body: some View {
    BlockList(parent: doc, contentStart: 0, renderer: renderer)
      .textSelection(.enabled)
  }
}

extension DocumentRenderer {
  /// Default SwiftUI styling for marks that play no role SwiftUI's `Text` knows.
  func withSwiftUIStyles() -> DocumentRenderer {
    var copy = self
    if copy.inline.markStyles["highlight"] == nil {
      copy.inline.markStyles["highlight"] = { _, attributes in
        attributes.backgroundColor = Color.yellow.opacity(0.35)
      }
    }
    return copy
  }
}

private struct ScrollsCodeBlocksKey: EnvironmentKey {
  static let defaultValue = true
}

public extension EnvironmentValues {
  /// Whether code blocks scroll sideways (the default) or wrap. `ImageRenderer` draws no `ScrollView`.
  var scrollsCodeBlocks: Bool {
    get { self[ScrollsCodeBlocksKey.self] }
    set { self[ScrollsCodeBlocksKey.self] = newValue }
  }
}

struct BlockList: View {
  let parent: DocNode
  let contentStart: Int
  let renderer: DocumentRenderer
  var spacing: CGFloat = 12

  var body: some View {
    VStack(alignment: .leading, spacing: spacing) {
      ForEach(Array(renderer.children(of: parent, contentStart: contentStart).enumerated()), id: \.offset) { _, child in
        BlockView(node: child.node, position: child.position, renderer: renderer)
      }
    }
  }
}

struct BlockView: View {
  let node: DocNode
  let position: Int
  let renderer: DocumentRenderer

  @Environment(\.scrollsCodeBlocks) var scrollsCodeBlocks

  var inlineText: some View {
    Text(renderer.inline.render(node, contentStart: position + 1)).fixedSize(horizontal: false, vertical: true)
  }

  var body: some View {
    // Recursion through BlockList needs a concrete type.
    AnyView(content)
  }

  @ViewBuilder var content: some View {
    switch renderer.classifier.classify(node) {
    case .paragraph, .textblock:
      inlineText.frame(maxWidth: .infinity, alignment: .leading)
    case let .heading(level):
      inlineText.font(Self.headingFont(level)).bold()
    case .codeBlock:
      Group {
        if scrollsCodeBlocks {
          ScrollView(.horizontal) { inlineText.padding(10) }
        } else {
          inlineText.padding(10).frame(maxWidth: .infinity, alignment: .leading)
        }
      }
      .font(.system(.body, design: .monospaced))
      .background(Color.secondary.opacity(0.12), in: RoundedRectangle(cornerRadius: 6))
    case .blockquote:
      HStack(alignment: .top, spacing: 10) {
        Rectangle().fill(Color.secondary.opacity(0.5)).frame(width: 3)
        children.foregroundStyle(.secondary)
      }
      .fixedSize(horizontal: false, vertical: true)
    case .bulletList:
      list { _ in "•" }
    case let .orderedList(start):
      list { index in "\(start + index)." }
    case .listItem, .tableCell:
      children
    case .table:
      Grid(alignment: .topLeading, horizontalSpacing: 0, verticalSpacing: 0) {
        ForEach(Array(renderer.children(of: node, contentStart: position + 1).enumerated()), id: \.offset) { _, row in
          GridRow {
            ForEach(Array(renderer.children(of: row.node, contentStart: row.position + 1).enumerated()), id: \.offset) { _, cell in
              cellView(cell.node, position: cell.position)
            }
          }
        }
      }
      .overlay(Rectangle().stroke(Color.secondary.opacity(0.4)))
    case .tableRow:
      children
    case .horizontalRule:
      Divider()
    case let .image(src, alt):
      AsyncImage(url: URL(string: src)) { image in
        image.resizable().scaledToFit()
      } placeholder: {
        Text(alt ?? "Image").foregroundStyle(.secondary)
      }
      .frame(maxHeight: 240)
      .accessibilityLabel(alt ?? "")
    case .container:
      // A block type with no role this renderer knows: show its content, set apart.
      children
        .padding(10)
        .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 6))
    case .atom:
      Text("[\(node.type)]").foregroundStyle(.secondary)
    }
  }

  var children: some View {
    BlockList(parent: node, contentStart: position + 1, renderer: renderer, spacing: 8)
  }

  func list(marker: @escaping (Int) -> String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      ForEach(Array(renderer.children(of: node, contentStart: position + 1).enumerated()), id: \.offset) { index, item in
        HStack(alignment: .firstTextBaseline, spacing: 8) {
          Text(marker(index)).monospacedDigit()
          BlockView(node: item.node, position: item.position, renderer: renderer)
        }
      }
    }
  }

  func cellView(_ cell: DocNode, position: Int) -> some View {
    let header: Bool
    let colspan: Int
    if case let .tableCell(isHeader, span) = renderer.classifier.classify(cell) {
      header = isHeader
      colspan = span
    } else {
      header = false
      colspan = 1
    }
    return BlockList(parent: cell, contentStart: position + 1, renderer: renderer, spacing: 4)
      .fontWeight(header ? .semibold : nil)
      .padding(8)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(header ? Color.secondary.opacity(0.1) : Color.clear)
      .border(Color.secondary.opacity(0.3), width: 0.5)
      .gridCellColumns(colspan)
  }

  static func headingFont(_ level: Int) -> Font {
    switch level {
    case 1: .largeTitle
    case 2: .title
    case 3: .title2
    case 4: .title3
    default: .headline
    }
  }
}

struct RichTextView_Previews: PreviewProvider {
  static var previews: some View {
    let schema = try! DocumentSchema(json: Fixtures.data("manifest"))
    let doc = try! JSONDecoder().decode(DocNode.self, from: Fixtures.data("doc"))
    var renderer = DocumentRenderer(schema: schema)
    let noteLink: (Attrs) -> Attrs = { attrs in
      let id = attrs["noteId"]?.stringValue ?? ""
      return ["href": .string("/notes/" + id)]
    }
    renderer.roles.projections[.link] = ["note_link": noteLink]
    return ScrollView { RichTextView(doc: doc, renderer: renderer).padding() }
  }
}
#endif
