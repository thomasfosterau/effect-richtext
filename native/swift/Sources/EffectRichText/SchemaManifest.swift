import Foundation

/// A document schema described as JSON by `toManifest` (see `manifest/manifest.ts`).
public struct SchemaManifest: Codable, Sendable {
  public var format: String
  public var version: Int
  public var topNode: String
  public var nodes: [NodeTypeManifest]
  public var marks: [MarkTypeManifest]
  public var contentMachines: [ContentMachine]
  public var roles: [RoleManifest]
}

public struct AttrManifest: Codable, Sendable {
  public var `default`: JSONValue?
  public var required: Bool
  /// The attribute's Effect Schema as JSON Schema; `{}` when unchecked.
  public var jsonSchema: JSONValue
}

public struct RoleBinding: Codable, Sendable {
  public enum Projection: String, Codable, Sendable {
    /// The attributes are the role's view.
    case identity
    /// A JavaScript function projects the attributes; native code must supply its own.
    case custom
  }

  public var id: String
  public var direct: Bool
  public var projection: Projection
  public var settable: Bool
}

public struct NodeTypeManifest: Codable, Sendable {
  public enum Kind: String, Codable, Sendable { case text, inline, textblock, block }

  public var name: String
  public var kind: Kind
  public var groups: [String]
  public var atom: Bool
  public var leaf: Bool
  public var code: Bool
  public var whitespace: String
  public var isolating: Bool
  public var defining: Bool
  public var linebreakReplacement: Bool
  public var content: Int
  /// The marks allowed in this node's content; nil means all.
  public var marks: [String]?
  public var attrs: [String: AttrManifest]
  public var roles: [RoleBinding]
}

public struct MarkTypeManifest: Codable, Sendable {
  public var name: String
  public var rank: Int
  public var groups: [String]
  public var inclusive: Bool
  public var spanning: Bool
  public var code: Bool
  public var excludes: [String]
  public var attrs: [String: AttrManifest]
  public var roles: [RoleBinding]
}

/// A content expression compiled to a deterministic automaton; state 0 is the start.
public struct ContentMachine: Codable, Sendable {
  public struct Edge: Codable, Sendable {
    public var type: String
    public var next: Int

    public init(from decoder: Decoder) throws {
      var container = try decoder.unkeyedContainer()
      type = try container.decode(String.self)
      next = try container.decode(Int.self)
    }

    public func encode(to encoder: Encoder) throws {
      var container = encoder.unkeyedContainer()
      try container.encode(type)
      try container.encode(next)
    }
  }

  public struct State: Codable, Sendable {
    public var validEnd: Bool
    public var next: [Edge]
  }

  public var states: [State]

  /// Whether a sequence of child type names matches the expression.
  public func matches<S: Sequence>(_ types: S) -> Bool where S.Element == String {
    var state = 0
    for type in types {
      guard let edge = states[state].next.first(where: { $0.type == type }) else { return false }
      state = edge.next
    }
    return states[state].validEnd
  }
}

public struct RoleManifest: Codable, Sendable {
  public var id: String
  public var kind: String
  public var extends: [String]
  /// The role's view, as JSON Schema of its JSON encoding.
  public var view: JSONValue
}
