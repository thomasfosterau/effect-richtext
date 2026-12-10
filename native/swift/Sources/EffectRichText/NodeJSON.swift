import Foundation

/// A node in effect-richtext's (ProseMirror's) JSON format, as `Node.toJSON` writes it.
public struct NodeJSON: Codable, Hashable, Sendable {
  public var type: String
  public var attrs: Attrs?
  public var content: [NodeJSON]?
  public var marks: [MarkJSON]?
  public var text: String?
  /// Role views computed by TypeScript (`toRenderJSON`), by role id. Absent in stored documents.
  public var roles: [String: Attrs]?

  public init(
    type: String, attrs: Attrs? = nil, content: [NodeJSON]? = nil, marks: [MarkJSON]? = nil, text: String? = nil,
    roles: [String: Attrs]? = nil
  ) {
    self.type = type
    self.attrs = attrs
    self.content = content
    self.marks = marks
    self.text = text
    self.roles = roles
  }

  public var children: [NodeJSON] { content ?? [] }
  public var isText: Bool { type == "text" }

  /// The node's size in document positions: text counts UTF-16 code units, as JavaScript strings do;
  /// a leaf counts 1; any other node 2 plus its content.
  public func nodeSize(in schema: DocumentSchema) -> Int {
    if let text { return text.utf16.count }
    if schema.node(type)?.leaf ?? children.isEmpty { return 1 }
    return 2 + children.reduce(0) { $0 + $1.nodeSize(in: schema) }
  }

  /// The text of the node and its descendants, without separators.
  public var textContent: String {
    text ?? children.map(\.textContent).joined()
  }
}

/// A mark in effect-richtext's JSON format.
public struct MarkJSON: Codable, Hashable, Sendable {
  public var type: String
  public var attrs: Attrs?
  /// Role views computed by TypeScript, by role id.
  public var roles: [String: Attrs]?

  public init(type: String, attrs: Attrs? = nil, roles: [String: Attrs]? = nil) {
    self.type = type
    self.attrs = attrs
    self.roles = roles
  }
}
