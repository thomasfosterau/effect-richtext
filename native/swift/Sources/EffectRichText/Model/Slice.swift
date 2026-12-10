import Foundation

/// A piece of a document: a fragment with how deep it is open at its start and end.
public struct Slice: Sendable, CustomStringConvertible {
  public let content: Fragment
  public let openStart: Int
  public let openEnd: Int

  public init(_ content: Fragment, openStart: Int, openEnd: Int) {
    self.content = content
    self.openStart = openStart
    self.openEnd = openEnd
  }

  public static let empty = Slice(.empty, openStart: 0, openEnd: 0)

  /// The size this slice adds when inserted.
  public var size: Int { content.size - openStart - openEnd }

  /// The slice with a fragment inserted at a position, or nil when it doesn't fit there.
  public func insertAt(_ pos: Int, _ fragment: Fragment) -> Slice? {
    guard let inserted = try? insertInto(content, pos + openStart, fragment, openStart + 1, openEnd + 1, nil) else {
      return nil
    }
    return inserted.map { Slice($0, openStart: openStart, openEnd: openEnd) }
  }

  public func removeBetween(_ from: Int, _ to: Int) throws -> Slice {
    Slice(try removeRange(content, from + openStart, to + openStart), openStart: openStart, openEnd: openEnd)
  }

  public func eq(_ other: Slice) -> Bool {
    content.eq(other.content) && openStart == other.openStart && openEnd == other.openEnd
  }

  public var description: String { "\(content)(\(openStart),\(openEnd))" }

  public func toJSON() -> SliceJSON {
    guard content.size > 0 else { return SliceJSON(content: []) }
    return SliceJSON(content: content.toJSON(), openStart: openStart > 0 ? openStart : nil, openEnd: openEnd > 0 ? openEnd : nil)
  }

  /// A slice of a fragment, open as deep as its first and last children allow.
  public static func maxOpen(_ fragment: Fragment, openIsolating: Bool = true) -> Slice {
    Slice(
      fragment,
      openStart: openDepth(fragment, last: false, openIsolating: openIsolating),
      openEnd: openDepth(fragment, last: true, openIsolating: openIsolating)
    )
  }
}

/// A slice in effect-richtext's JSON format.
public struct SliceJSON: Codable, Hashable, Sendable {
  public var content: [NodeJSON]
  public var openStart: Int?
  public var openEnd: Int?

  public init(content: [NodeJSON], openStart: Int? = nil, openEnd: Int? = nil) {
    self.content = content
    self.openStart = openStart
    self.openEnd = openEnd
  }
}

private func openDepth(_ fragment: Fragment, last: Bool, openIsolating: Bool) -> Int {
  guard let node = last ? fragment.lastChild : fragment.firstChild, !node.isLeaf,
        openIsolating || !node.type.manifest.isolating else { return 0 }
  return 1 + openDepth(node.content, last: last, openIsolating: openIsolating)
}

private func removeRange(_ content: Fragment, _ from: Int, _ to: Int) throws -> Fragment {
  let (index, offset) = try content.findIndex(from)
  let child = content.maybeChild(index)
  let (indexTo, offsetTo) = try content.findIndex(to)
  if offset == from || child?.isText == true {
    if offsetTo != to, content.maybeChild(indexTo)?.isText != true {
      throw ModelError(.position, "Removing non-flat range")
    }
    return content.cut(0, from).append(content.cut(to))
  }
  guard index == indexTo, let child else { throw ModelError(.position, "Removing non-flat range") }
  return content.replaceChild(index, child.copy(try removeRange(child.content, from - offset - 1, to - offset - 1)))
}

private func insertInto(
  _ content: Fragment, _ dist: Int, _ insert: Fragment, _ openStart: Int, _ openEnd: Int, _ parent: Node?
) throws -> Fragment? {
  let (index, offset) = try content.findIndex(dist)
  let child = content.maybeChild(index)
  if offset == dist || child?.isText == true {
    if let parent, openStart <= 0, openEnd <= 0, !parent.canReplace(index, index, insert) { return nil }
    return content.cut(0, dist).append(insert).append(content.cut(dist))
  }
  guard let child else { return nil }
  let inner = try insertInto(
    child.content, dist - offset - 1, insert,
    index == 0 ? openStart - 1 : 0,
    index == content.childCount - 1 ? openEnd - 1 : 0,
    child
  )
  return inner.map { content.replaceChild(index, child.copy($0)) }
}

/// Replace the range between two resolved positions with a slice; the result must fit the schema.
func replaceSlice(_ from: ResolvedPos, _ to: ResolvedPos, _ slice: Slice) throws -> Node {
  if slice.openStart > from.depth { throw ModelError(.replace, "Inserted content deeper than insertion position") }
  if from.depth - slice.openStart != to.depth - slice.openEnd { throw ModelError(.replace, "Inconsistent open depths") }
  return try replaceOuter(from, to, slice, 0)
}

private func replaceOuter(_ from: ResolvedPos, _ to: ResolvedPos, _ slice: Slice, _ depth: Int) throws -> Node {
  let index = from.index(depth)
  let node = from.node(depth)
  if index == to.index(depth), depth < from.depth - slice.openStart {
    let inner = try replaceOuter(from, to, slice, depth + 1)
    return node.copy(node.content.replaceChild(index, inner))
  } else if slice.content.size == 0 {
    return try close(node, try replaceTwoWay(from, to, depth))
  } else if slice.openStart == 0, slice.openEnd == 0, from.depth == depth, to.depth == depth {
    let parent = from.parent
    let content = parent.content
    return try close(parent, content.cut(0, from.parentOffset).append(slice.content).append(content.cut(to.parentOffset)))
  } else {
    let (start, end) = try prepareSliceForReplace(slice, from)
    return try close(node, try replaceThreeWay(from, start, end, to, depth))
  }
}

private func checkJoin(_ main: Node, _ sub: Node) throws {
  guard sub.type.compatibleContent(main.type) else {
    throw ModelError(.replace, "Cannot join \(sub.type.name) onto \(main.type.name)")
  }
}

private func joinable(_ before: ResolvedPos, _ after: ResolvedPos, _ depth: Int) throws -> Node {
  let node = before.node(depth)
  try checkJoin(node, after.node(depth))
  return node
}

private func addNode(_ child: Node, _ target: inout [Node]) {
  if let last = target.last, let text = child.text, let previous = last.text, child.sameMarkup(last) {
    target[target.count - 1] = child.withText(previous + text)
  } else {
    target.append(child)
  }
}

private func addRange(_ start: ResolvedPos?, _ end: ResolvedPos?, _ depth: Int, _ target: inout [Node]) {
  guard let anchor = end ?? start else { return }
  let node = anchor.node(depth)
  var startIndex = 0
  let endIndex = end?.index(depth) ?? node.childCount
  if let start {
    startIndex = start.index(depth)
    if start.depth > depth {
      startIndex += 1
    } else if start.textOffset > 0 {
      if let text = start.nodeAfter { addNode(text, &target) }
      startIndex += 1
    }
  }
  if startIndex < endIndex {
    for child in node.content.content[startIndex ..< endIndex] { addNode(child, &target) }
  }
  if let end, end.depth == depth, end.textOffset > 0, let text = end.nodeBefore { addNode(text, &target) }
}

private func close(_ node: Node, _ content: Fragment) throws -> Node {
  try node.type.checkContent(content)
  return node.copy(content)
}

private func replaceThreeWay(
  _ from: ResolvedPos, _ start: ResolvedPos, _ end: ResolvedPos, _ to: ResolvedPos, _ depth: Int
) throws -> Fragment {
  let openStart = from.depth > depth ? try joinable(from, start, depth + 1) : nil
  let openEnd = to.depth > depth ? try joinable(end, to, depth + 1) : nil
  var content: [Node] = []
  addRange(nil, from, depth, &content)
  if let openStart, let openEnd, start.index(depth) == end.index(depth) {
    try checkJoin(openStart, openEnd)
    addNode(try close(openStart, try replaceThreeWay(from, start, end, to, depth + 1)), &content)
  } else {
    if let openStart { addNode(try close(openStart, try replaceTwoWay(from, start, depth + 1)), &content) }
    addRange(start, end, depth, &content)
    if let openEnd { addNode(try close(openEnd, try replaceTwoWay(end, to, depth + 1)), &content) }
  }
  addRange(to, nil, depth, &content)
  return Fragment(content)
}

private func replaceTwoWay(_ from: ResolvedPos, _ to: ResolvedPos, _ depth: Int) throws -> Fragment {
  var content: [Node] = []
  addRange(nil, from, depth, &content)
  if from.depth > depth {
    let type = try joinable(from, to, depth + 1)
    addNode(try close(type, try replaceTwoWay(from, to, depth + 1)), &content)
  }
  addRange(to, nil, depth, &content)
  return Fragment(content)
}

private func prepareSliceForReplace(_ slice: Slice, _ along: ResolvedPos) throws -> (ResolvedPos, ResolvedPos) {
  let extra = along.depth - slice.openStart
  var node = along.node(extra).copy(slice.content)
  for i in stride(from: extra - 1, through: 0, by: -1) {
    node = along.node(i).copy(Fragment.from(node))
  }
  return (
    try node.resolve(slice.openStart + extra),
    try node.resolve(node.content.size - slice.openEnd - extra)
  )
}
