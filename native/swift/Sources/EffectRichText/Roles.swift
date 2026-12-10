import Foundation

/// A role id, as `Role.make` names it. The core catalog mirrors `Role.*` in `/Model`.
public struct RoleID: RawRepresentable, Hashable, Sendable, ExpressibleByStringLiteral {
  public var rawValue: String
  public init(rawValue: String) { self.rawValue = rawValue }
  public init(stringLiteral value: String) { rawValue = value }

  public static let paragraph: RoleID = "paragraph"
  public static let heading: RoleID = "heading"
  public static let blockquote: RoleID = "blockquote"
  public static let codeBlock: RoleID = "code_block"
  public static let horizontalRule: RoleID = "horizontal_rule"
  public static let image: RoleID = "image"
  public static let hardBreak: RoleID = "hard_break"
  public static let link: RoleID = "link"
  public static let mention: RoleID = "mention"
  public static let strong: RoleID = "strong"
  public static let emphasis: RoleID = "emphasis"
  public static let code: RoleID = "code"
  public static let table: RoleID = "table"
  public static let tableRow: RoleID = "table_row"
  public static let tableCell: RoleID = "table_cell"
  public static let tableHeader: RoleID = "table_header"
}

/// How a renderer reads a node as a role's view. Views use JSON's encoding: an absent `Option` is null or missing.
public struct RoleViews {
  public let schema: DocumentSchema
  /// Native projections for bindings the manifest marks `custom`, by role id and then type name.
  public var projections: [RoleID: [String: (Attrs) -> Attrs]] = [:]

  public init(schema: DocumentSchema) {
    self.schema = schema
  }

  /// A node's view of a role: the one TypeScript embedded in render JSON, else projected here.
  public func view(_ role: RoleID, of node: NodeJSON) -> Attrs? {
    node.roles?[role.rawValue] ?? view(role, typeName: node.type, attrs: schema.attrs(of: node))
  }

  public func view(_ role: RoleID, of mark: MarkJSON) -> Attrs? {
    mark.roles?[role.rawValue] ?? view(role, typeName: mark.type, attrs: schema.attrs(of: mark))
  }

  public func plays(_ typeName: String, _ role: RoleID) -> Bool {
    schema.binding(typeName, plays: role) != nil
  }

  private func view(_ role: RoleID, typeName: String, attrs: Attrs) -> Attrs? {
    guard let binding = schema.binding(typeName, plays: role) else { return nil }
    if binding.projection == .identity { return attrs }
    if let project = projections[role]?[typeName] { return project(attrs) }
    // Best effort for a JavaScript-only projection: assume the view's fields are attributes of the same name.
    return attrs
  }
}
