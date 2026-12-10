import Foundation

/// An error from the document model: a bad position, an invalid replace, content or attributes that don't fit
/// the schema, or malformed JSON. Steps turn these into failed results.
public struct ModelError: Error, Equatable, Sendable, CustomStringConvertible {
  public enum Kind: Sendable { case position, replace, content, attribute, json }

  public let kind: Kind
  public let message: String

  public init(_ kind: Kind, _ message: String) {
    self.kind = kind
    self.message = message
  }

  public var description: String { message }
}

/// A position in a node type's content expression: a state of its automaton.
public struct ContentMatch: Sendable {
  let machine: ContentMachine
  let state: Int

  /// Whether the content may end here.
  public var validEnd: Bool { machine.states[state].validEnd }

  /// The match after a node of the given type, or nil when the type isn't allowed here.
  public func matchType(_ type: NodeType) -> ContentMatch? {
    matchType(named: type.name)
  }

  func matchType(named name: String) -> ContentMatch? {
    for edge in machine.states[state].next where edge.type == name {
      return ContentMatch(machine: machine, state: edge.next)
    }
    return nil
  }

  /// The match after the fragment's children from `start` to `end`, or nil when they don't fit.
  public func matchFragment(_ fragment: Fragment, start: Int = 0, end: Int? = nil) -> ContentMatch? {
    var current = self
    let end = end ?? fragment.childCount
    guard start < end else { return self }
    for index in start ..< end {
      guard let next = current.matchType(named: fragment.content[index].type.name) else { return nil }
      current = next
    }
    return current
  }

  /// Whether this match and another allow some of the same node types next.
  public func compatible(_ other: ContentMatch) -> Bool {
    let mine = machine.states[state].next
    let theirs = other.machine.states[other.state].next
    return mine.contains { a in theirs.contains { b in a.type == b.type } }
  }

  /// The node type names allowed next, in the expression's order.
  public var nextTypeNames: [String] { machine.states[state].next.map(\.type) }
}

/// A node type of a loaded schema. Compare node types by identity.
public final class NodeType: Sendable, CustomStringConvertible {
  public let name: String
  public let manifest: NodeTypeManifest
  public let contentMatch: ContentMatch
  /// Whether the node's content is inline (its expression starts with an inline type).
  public let inlineContent: Bool
  private let markSet: Set<String>?
  /// The attributes used when none are given, if every attribute has a default.
  public let defaultAttrs: Attrs?

  init(manifest: NodeTypeManifest, machine: ContentMachine, inlineContent: Bool) {
    name = manifest.name
    self.manifest = manifest
    contentMatch = ContentMatch(machine: machine, state: 0)
    self.inlineContent = inlineContent
    markSet = manifest.marks.map(Set.init)
    defaultAttrs = manifest.attrs.values.contains(where: \.required)
      ? nil
      : manifest.attrs.mapValues { $0.default ?? .null }
  }

  public var isText: Bool { manifest.kind == .text }
  public var isInline: Bool { manifest.kind == .text || manifest.kind == .inline }
  public var isBlock: Bool { !isInline }
  public var isTextblock: Bool { isBlock && inlineContent }
  public var isLeaf: Bool { manifest.leaf }
  public var isAtom: Bool { manifest.leaf || manifest.atom }
  public var description: String { name }

  public func allowsMarkType(_ type: MarkType) -> Bool {
    markSet.map { $0.contains(type.name) } ?? true
  }

  public func allowsMarks(_ marks: [Mark]) -> Bool {
    marks.allSatisfy { allowsMarkType($0.type) }
  }

  /// Whether a fragment is valid content: its children match the expression and carry allowed marks.
  public func validContent(_ content: Fragment) -> Bool {
    guard let match = contentMatch.matchFragment(content), match.validEnd else { return false }
    return content.content.allSatisfy { allowsMarks($0.marks) }
  }

  public func checkContent(_ content: Fragment) throws {
    guard validContent(content) else {
      throw ModelError(.content, "Invalid content for node \(name): \(content.description.prefix(50))")
    }
  }

  /// Whether this type allows some of the same content as another.
  public func compatibleContent(_ other: NodeType) -> Bool {
    self === other || contentMatch.compatible(other.contentMatch)
  }

  /// The attributes of a new node: the given values for declared attributes, defaults for the rest.
  /// Undeclared keys are dropped. Values aren't checked against the attributes' JSON Schemas.
  public func computeAttrs(_ given: Attrs?) throws -> Attrs {
    if given == nil, let defaultAttrs { return defaultAttrs }
    return try NodeType.computeAttrs(manifest.attrs, given)
  }

  static func computeAttrs(_ declared: [String: AttrManifest], _ given: Attrs?) throws -> Attrs {
    var built: Attrs = [:]
    for (name, attr) in declared {
      if let value = given?[name] {
        built[name] = value
      } else if attr.required {
        throw ModelError(.attribute, "No value supplied for attribute \(name)")
      } else {
        built[name] = attr.default ?? .null
      }
    }
    return built
  }

  /// Create a node of this type. The content isn't checked; see `createChecked`.
  public func create(attrs: Attrs? = nil, content: Fragment = .empty, marks: [Mark] = []) throws -> Node {
    if isText { throw ModelError(.content, "NodeType.create can't construct text nodes") }
    return Node(type: self, attrs: try computeAttrs(attrs), content: content, marks: Mark.setFrom(marks))
  }

  /// Create a node of this type, checking its content against the type's expression.
  public func createChecked(attrs: Attrs? = nil, content: Fragment = .empty, marks: [Mark] = []) throws -> Node {
    try checkContent(content)
    return try create(attrs: attrs, content: content, marks: marks)
  }
}

/// A mark type of a loaded schema. Compare mark types by identity.
public final class MarkType: Sendable, CustomStringConvertible {
  public let name: String
  public let manifest: MarkTypeManifest
  private let excluded: Set<String>

  init(manifest: MarkTypeManifest) {
    name = manifest.name
    self.manifest = manifest
    excluded = Set(manifest.excludes)
  }

  public var rank: Int { manifest.rank }
  public var inclusive: Bool { manifest.inclusive }
  public var description: String { name }

  /// Whether this mark type excludes another from the same set.
  public func excludes(_ other: MarkType) -> Bool { excluded.contains(other.name) }

  public func create(attrs: Attrs? = nil) throws -> Mark {
    Mark(type: self, attrs: try NodeType.computeAttrs(manifest.attrs, attrs))
  }

  /// The mark of this type in a set, if any.
  public func isInSet(_ set: [Mark]) -> Mark? { set.first { $0.type === self } }
}

extension DocumentSchema {
  /// A text node; throws for empty text, which the model doesn't allow.
  public func text(_ text: String, marks: [Mark] = []) throws -> Node {
    guard !text.isEmpty else { throw ModelError(.content, "Empty text nodes are not allowed") }
    guard let type = nodes["text"] else { throw ModelError(.content, "The schema has no text node type") }
    return Node(textType: type, text: text, marks: Mark.setFrom(marks))
  }

  public func nodeFromJSON(_ json: NodeJSON) throws -> Node {
    let marks = try (json.marks ?? []).map(markFromJSON)
    if json.type == "text" {
      guard let text = json.text else { throw ModelError(.json, "Invalid text node in JSON") }
      return try self.text(text, marks: marks)
    }
    let content = Fragment.fromArray(try (json.content ?? []).map(nodeFromJSON))
    guard let type = nodes[json.type] else { throw ModelError(.json, "Unknown node type: \(json.type)") }
    return try type.create(attrs: json.attrs, content: content, marks: marks)
  }

  public func markFromJSON(_ json: MarkJSON) throws -> Mark {
    guard let type = marks[json.type] else { throw ModelError(.json, "There is no mark type \(json.type) in this schema") }
    return try type.create(attrs: json.attrs)
  }

  public func sliceFromJSON(_ json: SliceJSON?) throws -> Slice {
    guard let json else { return .empty }
    return Slice(
      Fragment.fromArray(try json.content.map(nodeFromJSON)), openStart: json.openStart ?? 0, openEnd: json.openEnd ?? 0
    )
  }
}
