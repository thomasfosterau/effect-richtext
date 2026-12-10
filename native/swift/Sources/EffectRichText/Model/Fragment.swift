import Foundation

/// A node's children, with their total size in document positions.
public struct Fragment: Sendable, CustomStringConvertible {
  public let content: [Node]
  public let size: Int

  public init(_ content: [Node], size: Int? = nil) {
    self.content = content
    self.size = size ?? content.reduce(0) { $0 + $1.nodeSize }
  }

  public static let empty = Fragment([], size: 0)

  public var childCount: Int { content.count }
  public var firstChild: Node? { content.first }
  public var lastChild: Node? { content.last }
  public func maybeChild(_ index: Int) -> Node? { content.indices.contains(index) ? content[index] : nil }

  public func child(_ index: Int) throws -> Node {
    guard let found = maybeChild(index) else { throw ModelError(.position, "Index \(index) out of range for \(self)") }
    return found
  }

  /// Call `visit` for each child with its offset and index.
  public func forEach(_ visit: (Node, Int, Int) -> Void) {
    var pos = 0
    for (index, child) in content.enumerated() {
      visit(child, pos, index)
      pos += child.nodeSize
    }
  }

  /// Call `visit` for each descendant overlapping `from..<to`, with its position, parent and index.
  /// Returning false skips a node's children.
  public func nodesBetween(
    _ from: Int, _ to: Int, nodeStart: Int = 0, parent: Node? = nil, _ visit: (Node, Int, Node?, Int) -> Bool
  ) {
    var pos = 0
    var index = 0
    while pos < to, index < content.count {
      let child = content[index]
      let end = pos + child.nodeSize
      if end > from, visit(child, nodeStart + pos, parent, index), child.content.size > 0 {
        let start = pos + 1
        child.content.nodesBetween(
          max(0, from - start), min(child.content.size, to - start), nodeStart: nodeStart + start, parent: child, visit
        )
      }
      pos = end
      index += 1
    }
  }

  public func descendants(_ visit: (Node, Int, Node?, Int) -> Bool) {
    nodesBetween(0, size, visit)
  }

  /// The text between two positions, with `blockSeparator` between blocks and `leafText` for leaf nodes.
  public func textBetween(_ from: Int, _ to: Int, blockSeparator: String? = nil, leafText: String? = nil) -> String {
    var text = ""
    var first = true
    nodesBetween(from, to) { node, pos, _, _ in
      let nodeText: String
      if let string = node.text {
        nodeText = utf16Slice(string, max(from, pos) - pos, to - pos)
      } else if node.isLeaf {
        nodeText = leafText ?? ""
      } else {
        nodeText = ""
      }
      if node.isBlock, (node.isLeaf && !nodeText.isEmpty) || node.isTextblock, let blockSeparator {
        if first { first = false } else { text += blockSeparator }
      }
      text += nodeText
      return true
    }
    return text
  }

  /// This fragment followed by another, joining adjacent text nodes with the same marks.
  public func append(_ other: Fragment) -> Fragment {
    if other.size == 0 { return self }
    if size == 0 { return other }
    var nodes = content
    var rest = other.content[...]
    if let last = nodes.last, let first = rest.first, let text = last.text, let next = first.text, last.sameMarkup(first) {
      nodes[nodes.count - 1] = last.withText(text + next)
      rest = rest.dropFirst()
    }
    return Fragment(nodes + rest, size: size + other.size)
  }

  /// The part of the fragment between two positions.
  public func cut(_ from: Int, _ to: Int? = nil) -> Fragment {
    let to = to ?? size
    if from == 0, to == size { return self }
    var result: [Node] = []
    var resultSize = 0
    if to > from {
      var pos = 0
      var index = 0
      while pos < to, index < content.count {
        var child = content[index]
        let end = pos + child.nodeSize
        if end > from {
          if pos < from || end > to {
            child = child.isText
              ? child.cut(max(0, from - pos), min(child.nodeSize, to - pos))
              : child.cut(max(0, from - pos - 1), min(child.content.size, to - pos - 1))
          }
          result.append(child)
          resultSize += child.nodeSize
        }
        pos = end
        index += 1
      }
    }
    return Fragment(result, size: resultSize)
  }

  public func cutByIndex(_ from: Int, _ to: Int) -> Fragment {
    if from == to { return .empty }
    if from == 0, to == content.count { return self }
    return Fragment(Array(content[from ..< to]))
  }

  public func replaceChild(_ index: Int, _ node: Node) -> Fragment {
    let current = content[index]
    if current === node { return self }
    var copy = content
    copy[index] = node
    return Fragment(copy, size: size + node.nodeSize - current.nodeSize)
  }

  public func addToStart(_ node: Node) -> Fragment { Fragment([node] + content, size: size + node.nodeSize) }
  public func addToEnd(_ node: Node) -> Fragment { Fragment(content + [node], size: size + node.nodeSize) }

  public func eq(_ other: Fragment) -> Bool {
    content.count == other.content.count && zip(content, other.content).allSatisfy { $0.eq($1) }
  }

  /// The index of the child at a position, and the child's offset. A position between children gives the later.
  public func findIndex(_ pos: Int) throws -> (index: Int, offset: Int) {
    if pos == 0 { return (0, pos) }
    if pos == size { return (content.count, pos) }
    guard pos > 0, pos < size else { throw ModelError(.position, "Position \(pos) outside of fragment (\(self))") }
    var curPos = 0
    for (index, child) in content.enumerated() {
      let end = curPos + child.nodeSize
      if end >= pos {
        return end == pos ? (index + 1, end) : (index, curPos)
      }
      curPos = end
    }
    throw ModelError(.position, "Position \(pos) outside of fragment (\(self))")
  }

  public var description: String { "<" + innerDescription + ">" }
  var innerDescription: String { content.map(\.description).joined(separator: ", ") }

  public func toJSON() -> [NodeJSON] { content.map { $0.toJSON() } }

  /// A fragment of the given nodes, joining adjacent text nodes with the same marks.
  public static func fromArray(_ nodes: [Node]) -> Fragment {
    guard !nodes.isEmpty else { return .empty }
    var joined: [Node] = []
    joined.reserveCapacity(nodes.count)
    var size = 0
    for node in nodes {
      size += node.nodeSize
      if let last = joined.last, let text = node.text, let previous = last.text, last.sameMarkup(node) {
        joined[joined.count - 1] = node.withText(previous + text)
      } else {
        joined.append(node)
      }
    }
    return Fragment(joined, size: size)
  }

  public static func from(_ node: Node?) -> Fragment {
    node.map { Fragment([$0], size: $0.nodeSize) } ?? .empty
  }
}

/// The part of a string between two UTF-16 offsets, as JavaScript's `slice` counts them.
func utf16Slice(_ string: String, _ from: Int, _ to: Int? = nil) -> String {
  let units = string.utf16
  let count = units.count
  let start = min(max(0, from), count)
  let end = min(max(start, to ?? count), count)
  if start == 0, end == count { return string }
  let lower = units.index(units.startIndex, offsetBy: start)
  let upper = units.index(lower, offsetBy: end - start)
  return String(units[lower ..< upper]) ?? String(decoding: Array(units[lower ..< upper]), as: UTF16.self)
}
