import Foundation

/// Turns a textblock's inline content into an `AttributedString`, mapping marks by role.
public struct InlineRenderer {
  public var roles: RoleViews
  /// Extra styling for a mark, by mark type name; applied after the role's own attributes.
  public var markStyles: [String: (MarkJSON, inout AttributeContainer) -> Void] = [:]
  /// The text an inline atom shows, by type name, for atoms that play no role the renderer knows.
  public var atomText: [String: (NodeJSON, Attrs) -> String] = [:]
  /// The link targets that become links; a link outside it renders as plain text.
  public var linkPolicy: UrlPolicy = .links

  public init(roles: RoleViews) {
    self.roles = roles
  }

  var schema: DocumentSchema { roles.schema }

  /// The inline content of `textblock`, whose content starts at document position `contentStart`.
  public func render(_ textblock: NodeJSON, contentStart: Int = 0) -> AttributedString {
    var result = AttributedString()
    var position = contentStart
    for child in textblock.children {
      var run = AttributedString(text(of: child))
      var attributes = AttributeContainer()
      attributes[DocPositionAttribute.self] = position
      if !child.isText { attributes[DocAtomAttribute.self] = child.type }
      if let link = roles.view(.link, of: child), let url = url(link) { attributes.link = url }
      apply(child.marks ?? [], to: &attributes)
      run.mergeAttributes(attributes)
      result.append(run)
      position += child.nodeSize(in: schema)
    }
    return result
  }

  private func text(of node: NodeJSON) -> String {
    if let text = node.text { return text }
    let attrs = schema.attrs(of: node)
    if roles.plays(node.type, .hardBreak) { return "\n" }
    if let atom = atomText[node.type] { return atom(node, attrs) }
    if let mention = roles.view(.mention, of: node), let label = mention["label"]?.stringValue { return "@" + label }
    if let image = roles.view(.image, of: node) { return "[" + (image["alt"]?.stringValue ?? "image") + "]" }
    if let link = roles.view(.link, of: node), let title = link["title"]?.stringValue { return title }
    for key in ["label", "text", "title", "name"] {
      if let value = attrs[key]?.stringValue { return value }
    }
    return "[\(node.type)]"
  }

  /// A link view's target, if `linkPolicy` admits it.
  public func url(_ link: Attrs) -> URL? {
    guard let href = link["href"]?.stringValue, linkPolicy.admits(href) else { return nil }
    return URL(string: href)
  }

  private func apply(_ marks: [MarkJSON], to attributes: inout AttributeContainer) {
    guard !marks.isEmpty else { return }
    var played: [RoleID] = []
    for mark in marks {
      for role in [RoleID.strong, .emphasis, .code] where roles.plays(mark.type, role) { played.append(role) }
      if let link = roles.view(.link, of: mark), let url = url(link) {
        attributes.link = url
        played.append(.link)
      }
    }
    if !played.isEmpty { attributes[DocRolesAttribute.self] = played.map(\.rawValue) }
    #if canImport(Darwin)
    // `Text` draws these; swift-corelibs-foundation has no InlinePresentationIntent.
    var intent = InlinePresentationIntent()
    if played.contains(.strong) { intent.insert(.stronglyEmphasized) }
    if played.contains(.emphasis) { intent.insert(.emphasized) }
    if played.contains(.code) { intent.insert(.code) }
    if !intent.isEmpty { attributes.inlinePresentationIntent = intent }
    #endif
    attributes[DocMarksAttribute.self] = marks
    for mark in marks {
      markStyles[mark.type]?(mark, &attributes)
    }
  }
}
