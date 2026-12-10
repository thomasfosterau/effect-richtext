import Foundation

/// A document flattened to one string for a native text view, with the mapping between UTF-16 offsets in that
/// string and document positions.
///
/// Each textblock is a line and lines are separated by `"\n"`. Leaf blocks (a horizontal rule) are a line holding
/// one U+FFFC. Inline atoms are one U+FFFC, and hard breaks one U+2028. So inside a textblock, one UTF-16 unit is
/// one document position.
public struct TextProjection: Sendable {
  public struct Line: Sendable {
    /// Where the line starts in `text`.
    public let textStart: Int
    /// The line's length in UTF-16 units: a textblock's content size, or 1 for a leaf block.
    public let length: Int
    /// A textblock's content start, or a leaf block's position.
    public let docStart: Int
    public let node: Node
    /// The line's ancestors below the top node, outermost first.
    public let ancestors: [Node]

    public var textEnd: Int { textStart + length }
    public var isTextblock: Bool { node.isTextblock }
  }

  public static let atomCharacter = "\u{FFFC}"
  public static let hardBreakCharacter = "\u{2028}"

  public let text: String
  public let lines: [Line]
  /// The document's size in positions.
  public let docSize: Int

  /// Project a document. `isHardBreak` says which inline types are hard breaks.
  public init(_ doc: Node, isHardBreak: (NodeType) -> Bool = { $0.name == "hard_break" }) {
    var lines: [Line] = []
    var text = ""
    var offset = 0
    func visit(_ node: Node, contentStart: Int, ancestors: [Node]) {
      node.forEach { child, childOffset, _ in
        let pos = contentStart + childOffset
        if child.isTextblock || child.isLeaf {
          if !lines.isEmpty {
            text += "\n"
            offset += 1
          }
          let line: String
          if child.isTextblock {
            line = child.children.map { inline in
              inline.text ?? (isHardBreak(inline.type) ? TextProjection.hardBreakCharacter : TextProjection.atomCharacter)
            }.joined()
          } else {
            line = TextProjection.atomCharacter
          }
          let length = child.isTextblock ? child.content.size : 1
          lines.append(Line(
            textStart: offset, length: length, docStart: child.isTextblock ? pos + 1 : pos, node: child,
            ancestors: ancestors
          ))
          text += line
          offset += length
        } else {
          visit(child, contentStart: pos + 1, ancestors: ancestors + [child])
        }
      }
    }
    visit(doc, contentStart: 0, ancestors: [])
    self.text = text
    self.lines = lines
    docSize = doc.content.size
  }

  /// The UTF-16 length of `text`.
  public var length: Int { lines.last?.textEnd ?? 0 }

  /// The index of the line holding a text offset; an offset on a separator belongs to the line before it.
  public func lineIndex(atText offset: Int) -> Int? {
    guard !lines.isEmpty else { return nil }
    var low = 0
    var high = lines.count - 1
    while low < high {
      let mid = (low + high) / 2
      if lines[mid].textEnd < offset { low = mid + 1 } else { high = mid }
    }
    return low
  }

  /// The document position at a text offset.
  public func docPos(atText offset: Int) -> Int {
    guard let index = lineIndex(atText: offset) else { return 0 }
    let line = lines[index]
    let delta = Swift.min(Swift.max(0, offset - line.textStart), line.length)
    return line.isTextblock ? line.docStart + delta : line.docStart + (delta > 0 ? 1 : 0)
  }

  /// The text offset of a document position; a position between blocks goes to the start of the next line.
  public func textOffset(atDoc pos: Int) -> Int {
    for line in lines {
      if line.isTextblock {
        if pos < line.docStart { return line.textStart }
        if pos <= line.docStart + line.length { return line.textStart + pos - line.docStart }
      } else {
        if pos <= line.docStart { return line.textStart }
        if pos == line.docStart + 1 { return line.textEnd }
      }
    }
    return length
  }
}
