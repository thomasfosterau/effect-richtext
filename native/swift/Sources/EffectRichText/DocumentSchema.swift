import Foundation

/// A loaded schema manifest, indexed for lookups by type name and role.
public final class DocumentSchema: Sendable {
  public let manifest: SchemaManifest
  private let nodeTypes: [String: NodeTypeManifest]
  private let markTypes: [String: MarkTypeManifest]
  /// The schema's node types, for the document model.
  public let nodes: [String: NodeType]
  /// The schema's mark types, for the document model.
  public let marks: [String: MarkType]
  /// The type of the schema's top node.
  public let topNodeType: NodeType

  public enum LoadError: Error, Equatable {
    case unsupportedFormat(String, Int)
    case unknownTopNode(String)
  }

  public init(manifest: SchemaManifest) throws {
    guard manifest.format == "effect-richtext/schema-manifest", manifest.version == 1 else {
      throw LoadError.unsupportedFormat(manifest.format, manifest.version)
    }
    self.manifest = manifest
    nodeTypes = Dictionary(uniqueKeysWithValues: manifest.nodes.map { ($0.name, $0) })
    markTypes = Dictionary(uniqueKeysWithValues: manifest.marks.map { ($0.name, $0) })
    let marks = Dictionary(uniqueKeysWithValues: manifest.marks.map { ($0.name, MarkType(manifest: $0)) })
    self.marks = marks
    let kinds = Dictionary(uniqueKeysWithValues: manifest.nodes.map { ($0.name, $0.kind) })
    nodes = Dictionary(uniqueKeysWithValues: manifest.nodes.map { node in
      let machine = manifest.contentMachines[node.content]
      let first = machine.states.first?.next.first.flatMap { kinds[$0.type] }
      let inline = first == .text || first == .inline
      return (node.name, NodeType(manifest: node, machine: machine, inlineContent: inline))
    })
    guard let top = nodes[manifest.topNode] else { throw LoadError.unknownTopNode(manifest.topNode) }
    topNodeType = top
  }

  public convenience init(json: Data) throws {
    try self.init(manifest: JSONDecoder().decode(SchemaManifest.self, from: json))
  }

  public func node(_ name: String) -> NodeTypeManifest? { nodeTypes[name] }
  public func mark(_ name: String) -> MarkTypeManifest? { markTypes[name] }

  /// The role binding a node or mark type has for a role, directly or through a role extending it.
  public func binding(_ typeName: String, plays role: RoleID) -> RoleBinding? {
    (nodeTypes[typeName]?.roles ?? markTypes[typeName]?.roles ?? []).first { $0.id == role.rawValue }
  }

  public func nodeTypes(playing role: RoleID) -> [NodeTypeManifest] {
    manifest.nodes.filter { node in node.roles.contains { $0.id == role.rawValue } }
  }

  /// A node's attributes with the schema's defaults filled in.
  public func attrs(of node: NodeJSON) -> Attrs {
    Self.withDefaults(node.attrs, nodeTypes[node.type]?.attrs ?? [:])
  }

  public func attrs(of mark: MarkJSON) -> Attrs {
    Self.withDefaults(mark.attrs, markTypes[mark.type]?.attrs ?? [:])
  }

  private static func withDefaults(_ attrs: Attrs?, _ specs: [String: AttrManifest]) -> Attrs {
    var result = attrs ?? [:]
    for (name, spec) in specs where result[name] == nil {
      if let value = spec.default { result[name] = value }
    }
    return result
  }

  // MARK: Validation

  public struct Issue: Equatable, CustomStringConvertible, Sendable {
    /// Child indices from the top node.
    public var path: [Int]
    public var message: String
    public var description: String { "\(path): \(message)" }
  }

  /// Check a document against the schema: known types, content expressions, allowed marks and required
  /// attributes. Attribute values are not checked against their JSON Schemas here.
  public func validate(_ doc: NodeJSON) -> [Issue] {
    var issues: [Issue] = []
    if doc.type != manifest.topNode {
      issues.append(Issue(path: [], message: "top node is \(doc.type), not \(manifest.topNode)"))
    }
    check(doc, path: [], allowedMarks: nil, into: &issues)
    return issues
  }

  private func check(_ node: NodeJSON, path: [Int], allowedMarks: [String]?, into issues: inout [Issue]) {
    guard let type = nodeTypes[node.type] else {
      issues.append(Issue(path: path, message: "unknown node type \(node.type)"))
      return
    }
    for mark in node.marks ?? [] {
      if markTypes[mark.type] == nil {
        issues.append(Issue(path: path, message: "unknown mark type \(mark.type)"))
      } else if let allowedMarks, !allowedMarks.contains(mark.type) {
        issues.append(Issue(path: path, message: "mark \(mark.type) not allowed here"))
      }
    }
    for (name, spec) in type.attrs where spec.required && node.attrs?[name] == nil {
      issues.append(Issue(path: path, message: "\(node.type) needs attribute \(name)"))
    }
    if node.isText {
      if (node.text ?? "").isEmpty { issues.append(Issue(path: path, message: "empty text node")) }
      return
    }
    if !manifest.contentMachines[type.content].matches(node.children.map(\.type)) {
      issues.append(Issue(path: path, message: "invalid content for \(node.type)"))
    }
    for (index, child) in node.children.enumerated() {
      check(child, path: path + [index], allowedMarks: type.marks, into: &issues)
    }
  }
}
