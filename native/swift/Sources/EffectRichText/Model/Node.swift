import Foundation

/// An immutable document node: a type, attributes, marks and either children or (for text nodes) text.
/// Positions count as in effect-richtext: text by UTF-16 code unit, a leaf as 1, any other node as 2 plus
/// its content.
public final class Node: Sendable, CustomStringConvertible {
  public let type: NodeType
  public let attrs: Attrs
  public let content: Fragment
  public let marks: [Mark]
  /// The text of a text node; nil for other nodes.
  public let text: String?
  public let nodeSize: Int

  init(type: NodeType, attrs: Attrs, content: Fragment = .empty, marks: [Mark] = []) {
    self.type = type
    self.attrs = attrs
    self.content = content
    self.marks = marks
    text = nil
    nodeSize = type.isLeaf ? 1 : 2 + content.size
  }

  init(textType: NodeType, text: String, marks: [Mark]) {
    type = textType
    attrs = [:]
    content = .empty
    self.marks = marks
    self.text = text
    nodeSize = text.utf16.count
  }

  public var children: [Node] { content.content }
  public var childCount: Int { content.childCount }
  public var firstChild: Node? { content.firstChild }
  public var lastChild: Node? { content.lastChild }
  public func child(_ index: Int) throws -> Node { try content.child(index) }
  public func maybeChild(_ index: Int) -> Node? { content.maybeChild(index) }
  public func forEach(_ visit: (Node, Int, Int) -> Void) { content.forEach(visit) }

  public var isBlock: Bool { type.isBlock }
  public var isTextblock: Bool { type.isTextblock }
  public var inlineContent: Bool { type.inlineContent }
  public var isInline: Bool { type.isInline }
  public var isText: Bool { type.isText }
  public var isLeaf: Bool { type.isLeaf }
  public var isAtom: Bool { type.isAtom }

  public func nodesBetween(_ from: Int, _ to: Int, startPos: Int = 0, _ visit: (Node, Int, Node?, Int) -> Bool) {
    content.nodesBetween(from, to, nodeStart: startPos, parent: self, visit)
  }

  public func descendants(_ visit: (Node, Int, Node?, Int) -> Bool) {
    nodesBetween(0, content.size, visit)
  }

  public var textContent: String { text ?? textBetween(0, content.size, blockSeparator: "") }

  public func textBetween(_ from: Int, _ to: Int, blockSeparator: String? = nil, leafText: String? = nil) -> String {
    if let text { return utf16Slice(text, from, to) }
    return content.textBetween(from, to, blockSeparator: blockSeparator, leafText: leafText)
  }

  /// Whether two nodes have the same markup and content.
  public func eq(_ other: Node) -> Bool {
    if self === other { return true }
    guard sameMarkup(other) else { return false }
    if let text { return text == other.text }
    return other.text == nil && content.eq(other.content)
  }

  public func sameMarkup(_ other: Node) -> Bool { hasMarkup(other.type, attrs: other.attrs, marks: other.marks) }

  public func hasMarkup(_ type: NodeType, attrs: Attrs? = nil, marks: [Mark] = []) -> Bool {
    self.type === type && self.attrs == (attrs ?? type.defaultAttrs ?? [:]) && Mark.sameSet(self.marks, marks)
  }

  /// This node with other content (unchanged for text nodes).
  public func copy(_ content: Fragment) -> Node {
    if text != nil { return self }
    return Node(type: type, attrs: attrs, content: content, marks: marks)
  }

  /// This node with another set of marks.
  public func mark(_ marks: [Mark]) -> Node {
    if let text { return Node(textType: type, text: text, marks: marks) }
    return Node(type: type, attrs: attrs, content: content, marks: marks)
  }

  /// A text node with other text and the same marks.
  public func withText(_ newText: String) -> Node {
    if newText == text { return self }
    return Node(textType: type, text: newText, marks: marks)
  }

  /// The node with only the content between two positions (or, for text, the text between two offsets).
  public func cut(_ from: Int, _ to: Int? = nil) -> Node {
    if let text {
      let to = to ?? nodeSize
      if from == 0, to == nodeSize { return self }
      return withText(utf16Slice(text, from, to))
    }
    let to = to ?? content.size
    if from == 0, to == content.size { return self }
    return copy(content.cut(from, to))
  }

  /// The slice of the document between two positions.
  public func slice(_ from: Int, _ to: Int? = nil, includeParents: Bool = false) throws -> Slice {
    let to = to ?? content.size
    if from == to { return .empty }
    let rFrom = try resolve(from)
    let rTo = try resolve(to)
    let depth = includeParents ? 0 : rFrom.sharedDepth(to)
    let start = rFrom.start(depth)
    let node = rFrom.node(depth)
    return Slice(node.content.cut(rFrom.pos - start, rTo.pos - start), openStart: rFrom.depth - depth, openEnd: rTo.depth - depth)
  }

  /// Replace the content between two positions with a slice, which must fit.
  public func replace(_ from: Int, _ to: Int, _ slice: Slice) throws -> Node {
    try replaceSlice(try resolve(from), try resolve(to), slice)
  }

  /// The node directly after a position.
  public func nodeAt(_ pos: Int) -> Node? {
    var node = self
    var pos = pos
    while true {
      guard pos >= 0, pos <= node.content.size, let found = try? node.content.findIndex(pos),
            let child = node.content.maybeChild(found.index) else { return nil }
      if found.offset == pos || child.isText { return child }
      node = child
      pos -= found.offset + 1
    }
  }

  public func childAfter(_ pos: Int) throws -> (node: Node?, index: Int, offset: Int) {
    let (index, offset) = try content.findIndex(pos)
    return (content.maybeChild(index), index, offset)
  }

  public func childBefore(_ pos: Int) throws -> (node: Node?, index: Int, offset: Int) {
    if pos == 0 { return (nil, 0, 0) }
    let (index, offset) = try content.findIndex(pos)
    if offset < pos { return (content.content[index], index, offset) }
    let node = content.content[index - 1]
    return (node, index - 1, offset - node.nodeSize)
  }

  public func resolve(_ pos: Int) throws -> ResolvedPos { try ResolvedPos.resolve(self, pos) }

  /// Whether a mark of the given type occurs between two positions.
  public func rangeHasMark(_ from: Int, _ to: Int, _ type: MarkType) -> Bool {
    var found = false
    if to > from {
      nodesBetween(from, to) { node, _, _, _ in
        if type.isInSet(node.marks) != nil { found = true }
        return !found
      }
    }
    return found
  }

  public func contentMatchAt(_ index: Int) throws -> ContentMatch {
    guard let match = type.contentMatch.matchFragment(content, end: index) else {
      throw ModelError(.content, "Called contentMatchAt on a node with invalid content")
    }
    return match
  }

  /// Whether replacing the children from `from` to `to` with part of a fragment gives valid content.
  public func canReplace(
    _ from: Int, _ to: Int, _ replacement: Fragment = .empty, start: Int = 0, end: Int? = nil
  ) -> Bool {
    let end = end ?? replacement.childCount
    guard start <= end, let one = try? contentMatchAt(from).matchFragment(replacement, start: start, end: end),
          let two = one.matchFragment(content, start: to), two.validEnd else { return false }
    for index in start ..< end where !type.allowsMarks(replacement.content[index].marks) { return false }
    return true
  }

  public func canReplaceWith(_ from: Int, _ to: Int, _ nodeType: NodeType, marks: [Mark]? = nil) -> Bool {
    if let marks, !type.allowsMarks(marks) { return false }
    guard let start = try? contentMatchAt(from).matchType(nodeType),
          let end = start.matchFragment(content, start: to) else { return false }
    return end.validEnd
  }

  public func canAppend(_ other: Node) -> Bool {
    if other.content.size > 0 { return canReplace(childCount, childCount, other.content) }
    return type.compatibleContent(other.type)
  }

  /// Check the node and its descendants against the schema; throws a `ModelError` when they don't fit.
  public func check() throws {
    try type.checkContent(content)
    var copy: [Mark] = []
    for mark in marks { copy = mark.addToSet(copy) }
    guard Mark.sameSet(copy, marks) else {
      throw ModelError(.content, "Invalid collection of marks for node \(type.name): \(marks.map(\.type.name).joined(separator: ","))")
    }
    for child in content.content { try child.check() }
  }

  public func toJSON() -> NodeJSON {
    NodeJSON(
      type: type.name,
      attrs: attrs.isEmpty ? nil : attrs,
      content: content.size > 0 ? content.toJSON() : nil,
      marks: marks.isEmpty ? nil : marks.map { $0.toJSON() },
      text: text
    )
  }

  public var description: String {
    var name = text.map { "\"\($0)\"" } ?? type.name
    if content.size > 0 { name += "(" + content.innerDescription + ")" }
    return marks.reversed().reduce(name) { inner, mark in "\(mark.type.name)(\(inner))" }
  }
}
