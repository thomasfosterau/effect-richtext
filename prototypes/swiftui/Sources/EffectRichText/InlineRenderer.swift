import Foundation

/// Turns a textblock's inline content into an `AttributedString`, mapping marks by role.
public struct InlineRenderer {
  public var roles: RoleViews
  /// Extra styling for a mark, by mark type name; applied after the role's own attributes.
  public var markStyles: [String: (DocMark, inout AttributeContainer) -> Void] = [:]
  /// The text an inline atom shows, by type name, for atoms that play no role the renderer knows.
  public var atomText: [String: (DocNode, Attrs) -> String] = [:]

  public init(roles: RoleViews) {
    self.roles = roles
  }

  var schema: DocumentSchema { roles.schema }

  /// The inline content of `textblock`, whose content starts at document position `contentStart`.
  public func render(_ textblock: DocNode, contentStart: Int = 0) -> AttributedString {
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

  private func text(of node: DocNode) -> String {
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

  private func url(_ link: Attrs) -> URL? {
    link["href"]?.stringValue.flatMap { URL(string: $0) }
  }

  private func apply(_ marks: [DocMark], to attributes: inout AttributeContainer) {
    guard !marks.isEmpty else { return }
    var intent = InlinePresentationIntent()
    for mark in marks {
      if roles.plays(mark.type, .strong) { intent.insert(.stronglyEmphasized) }
      if roles.plays(mark.type, .emphasis) { intent.insert(.emphasized) }
      if roles.plays(mark.type, .code) { intent.insert(.code) }
      if let link = roles.view(.link, of: mark), let url = url(link) { attributes.link = url }
    }
    if !intent.isEmpty { attributes.inlinePresentationIntent = intent }
    attributes[DocMarksAttribute.self] = marks
    for mark in marks {
      markStyles[mark.type]?(mark, &attributes)
    }
  }
}
