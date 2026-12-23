import Foundation

/// A position resolved in a document: the nodes that contain it, with the index and start offset at each depth.
public struct ResolvedPos: Sendable {
  struct Level: Sendable {
    let node: Node
    let index: Int
    /// The absolute position of the child at `index`.
    let offset: Int
  }

  public let pos: Int
  let path: [Level]
  /// The offset of the position in its parent node.
  public let parentOffset: Int

  /// How many ancestors the position has: 0 for a position directly in the document.
  public var depth: Int { path.count - 1 }

  func resolveDepth(_ value: Int?) -> Int {
    guard let value else { return depth }
    return value < 0 ? depth + value : value
  }

  public var parent: Node { node(depth) }
  public var doc: Node { node(0) }

  /// The ancestor node at a depth (default: the parent).
  public func node(_ depth: Int? = nil) -> Node { path[resolveDepth(depth)].node }
  /// The index in the ancestor at a depth.
  public func index(_ depth: Int? = nil) -> Int { path[resolveDepth(depth)].index }

  /// The index pointing after this position in the ancestor at a depth.
  public func indexAfter(_ depth: Int? = nil) -> Int {
    let depth = resolveDepth(depth)
    return index(depth) + (depth == self.depth && textOffset == 0 ? 0 : 1)
  }

  /// The position at the start of the ancestor at a depth.
  public func start(_ depth: Int? = nil) -> Int {
    let depth = resolveDepth(depth)
    return depth == 0 ? 0 : path[depth - 1].offset + 1
  }

  /// The position at the end of the ancestor at a depth.
  public func end(_ depth: Int? = nil) -> Int {
    let depth = resolveDepth(depth)
    return start(depth) + node(depth).content.size
  }

  /// The position before the ancestor at a depth (or after it, for `after`).
  public func before(_ depth: Int? = nil) throws -> Int {
    let depth = resolveDepth(depth)
    guard depth > 0 else { throw ModelError(.position, "There is no position before the top-level node") }
    return depth == self.depth + 1 ? pos : path[depth - 1].offset
  }

  public func after(_ depth: Int? = nil) throws -> Int {
    let depth = resolveDepth(depth)
    guard depth > 0 else { throw ModelError(.position, "There is no position after the top-level node") }
    return depth == self.depth + 1 ? pos : path[depth - 1].offset + path[depth].node.nodeSize
  }

  /// The offset into a text node when the position points inside one; 0 otherwise.
  public var textOffset: Int { pos - path[path.count - 1].offset }

  public var nodeAfter: Node? {
    let parent = self.parent
    let index = index(depth)
    if index == parent.childCount { return nil }
    let child = parent.content.content[index]
    return textOffset > 0 ? child.cut(textOffset) : child
  }

  public var nodeBefore: Node? {
    let index = index(depth)
    if textOffset > 0 { return parent.content.content[index].cut(0, textOffset) }
    return index == 0 ? nil : parent.content.content[index - 1]
  }

  public func posAtIndex(_ index: Int, depth: Int? = nil) -> Int {
    let depth = resolveDepth(depth)
    let node = path[depth].node
    var pos = depth == 0 ? 0 : path[depth - 1].offset + 1
    for i in 0 ..< index { pos += node.content.content[i].nodeSize }
    return pos
  }

  /// The marks at this position, as a cursor here would get them.
  public func marks() -> [Mark] {
    let parent = self.parent
    let index = index()
    if parent.content.size == 0 { return [] }
    if textOffset > 0 { return parent.content.content[index].marks }
    var main = parent.content.maybeChild(index - 1)
    var other = parent.content.maybeChild(index)
    if main == nil { swap(&main, &other) }
    guard let first = main else { return [] }
    return inclusiveMarks(first.marks, other?.marks ?? [])
  }

  /// The marks after this position to keep when deleting up to `end`, or nil when not in inline content.
  public func marksAcross(_ end: ResolvedPos) -> [Mark]? {
    let index = index()
    guard index < parent.childCount else { return nil }
    let after = parent.content.content[index]
    guard after.isInline else { return nil }
    let endIndex = end.index()
    let next = endIndex < end.parent.childCount ? end.parent.content.content[endIndex].marks : []
    return inclusiveMarks(after.marks, next)
  }

  /// The depth of the deepest ancestor that also contains a position.
  public func sharedDepth(_ pos: Int) -> Int {
    var depth = self.depth
    while depth > 0, !(start(depth) <= pos && end(depth) >= pos) { depth -= 1 }
    return depth
  }

  public func blockRange(_ other: ResolvedPos? = nil, where predicate: ((Node) -> Bool)? = nil) -> NodeRange? {
    let other = other ?? self
    if other.pos < pos { return other.blockRange(self, where: predicate) }
    var depth = self.depth - (parent.inlineContent || pos == other.pos ? 1 : 0)
    while depth >= 0 {
      if other.pos <= end(depth), predicate?(node(depth)) ?? true { return NodeRange(from: self, to: other, depth: depth) }
      depth -= 1
    }
    return nil
  }

  public func sameParent(_ other: ResolvedPos) -> Bool { pos - parentOffset == other.pos - other.parentOffset }
  public func max(_ other: ResolvedPos) -> ResolvedPos { other.pos > pos ? other : self }
  public func min(_ other: ResolvedPos) -> ResolvedPos { other.pos < pos ? other : self }

  static func resolve(_ doc: Node, _ pos: Int) throws -> ResolvedPos {
    guard pos >= 0, pos <= doc.content.size else { throw ModelError(.position, "Position \(pos) out of range") }
    var path: [Level] = []
    var start = 0
    var parentOffset = pos
    var node = doc
    while true {
      let (index, offset) = try node.content.findIndex(parentOffset)
      let rem = parentOffset - offset
      path.append(Level(node: node, index: index, offset: start + offset))
      if rem == 0 { break }
      guard let child = node.content.maybeChild(index) else {
        throw ModelError(.position, "Position \(pos) out of range")
      }
      node = child
      if child.isText { break }
      parentOffset = rem - 1
      start += offset + 1
    }
    return ResolvedPos(pos: pos, path: path, parentOffset: parentOffset)
  }
}

private func inclusiveMarks(_ marks: [Mark], _ next: [Mark]) -> [Mark] {
  marks.filter { $0.type.inclusive || $0.isInSet(next) }
}

/// A flat range of a node's children between two resolved positions.
public struct NodeRange: Sendable {
  public let from: ResolvedPos
  public let to: ResolvedPos
  public let depth: Int

  public var start: Int { (try? from.before(depth + 1)) ?? 0 }
  public var end: Int { (try? to.after(depth + 1)) ?? 0 }
  public var parent: Node { from.node(depth) }
  public var startIndex: Int { from.index(depth) }
  public var endIndex: Int { to.indexAfter(depth) }
}
