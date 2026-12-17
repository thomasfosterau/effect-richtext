import Foundation

/// What a block renders as: a known role, or a structural fallback for types playing none.
public enum BlockKind: Equatable, Sendable {
  case paragraph
  case heading(level: Int)
  case codeBlock(language: String?)
  case blockquote
  case bulletList
  case orderedList(start: Int)
  case listItem
  case table
  case tableRow
  case tableCell(header: Bool, colspan: Int)
  case horizontalRule
  case image(src: String, alt: String?)
  /// A textblock playing no known role: rendered like a paragraph.
  case textblock
  /// A block of blocks playing no known role: its children, set apart.
  case container
  /// A leaf block playing no known role.
  case atom
}

public struct BlockClassifier {
  public var roles: RoleViews
  /// Overrides by type name, checked before roles.
  public var overrides: [String: (NodeJSON) -> BlockKind] = [:]
  /// The image sources that render as images; an image outside it falls back to its alt text.
  public var imagePolicy: UrlPolicy = .images

  public init(roles: RoleViews) {
    self.roles = roles
  }

  public func classify(_ node: NodeJSON) -> BlockKind {
    if let override = overrides[node.type] { return override(node) }
    if let kind = byRole(node) { return kind }
    // Lists play no roles yet in /SchemaList, so they are recognised by name.
    switch node.type {
    case "bullet_list": return .bulletList
    case "ordered_list": return .orderedList(start: roles.schema.attrs(of: node)["order"]?.intValue ?? 1)
    case "list_item": return .listItem
    default: break
    }
    switch roles.schema.node(node.type)?.kind {
    case .textblock: return .textblock
    case .block: return node.children.isEmpty && roles.schema.node(node.type)?.leaf == true ? .atom : .container
    default: return .atom
    }
  }

  private func byRole(_ node: NodeJSON) -> BlockKind? {
    if roles.plays(node.type, .paragraph) {
      // A paragraph holding only an image shows the image as a block.
      if node.children.count == 1, let image = roles.view(.image, of: node.children[0]),
         let src = image["src"]?.stringValue, imagePolicy.admits(src) {
        return .image(src: src, alt: image["alt"]?.stringValue)
      }
      return .paragraph
    }
    if let heading = roles.view(.heading, of: node) { return .heading(level: heading["level"]?.intValue ?? 1) }
    if let code = roles.view(.codeBlock, of: node) { return .codeBlock(language: code["language"]?.stringValue) }
    if roles.plays(node.type, .blockquote) { return .blockquote }
    if roles.plays(node.type, .horizontalRule) { return .horizontalRule }
    if roles.plays(node.type, .table) { return .table }
    if roles.plays(node.type, .tableRow) { return .tableRow }
    if let cell = roles.view(.tableHeader, of: node) { return .tableCell(header: true, colspan: cell["colspan"]?.intValue ?? 1) }
    if let cell = roles.view(.tableCell, of: node) { return .tableCell(header: false, colspan: cell["colspan"]?.intValue ?? 1) }
    if let image = roles.view(.image, of: node), let src = image["src"]?.stringValue, imagePolicy.admits(src) {
      return .image(src: src, alt: image["alt"]?.stringValue)
    }
    return nil
  }
}
