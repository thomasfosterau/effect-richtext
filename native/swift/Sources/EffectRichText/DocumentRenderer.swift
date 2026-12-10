import Foundation

/// Everything a view needs to render a document of one schema: roles, block kinds, inline text.
public struct DocumentRenderer {
  public var schema: DocumentSchema { roles.schema }
  public var roles: RoleViews {
    didSet {
      classifier.roles = roles
      inline.roles = roles
    }
  }
  public var classifier: BlockClassifier
  public var inline: InlineRenderer

  public init(schema: DocumentSchema) {
    let roles = RoleViews(schema: schema)
    self.roles = roles
    classifier = BlockClassifier(roles: roles)
    inline = InlineRenderer(roles: roles)
  }

  /// A node's children with the document position each starts at, given where the node's content starts
  /// (0 for the top node, a node's own position plus 1 otherwise).
  public func children(of node: NodeJSON, contentStart: Int) -> [(node: NodeJSON, position: Int)] {
    var position = contentStart
    return node.children.map { child in
      defer { position += child.nodeSize(in: schema) }
      return (child, position)
    }
  }
}
