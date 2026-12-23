import Foundation

/// Set an attribute of the node at a position.
public struct AttrStep: Step {
  public let pos: Int
  public let attr: String
  public let value: JSONValue

  public init(pos: Int, attr: String, value: JSONValue) {
    self.pos = pos
    self.attr = attr
    self.value = value
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      guard let node = doc.nodeAt(pos) else { return .fail("No node at attribute step's position") }
      var attrs = node.attrs
      attrs[attr] = value
      let updated = try node.type.create(attrs: attrs, marks: node.marks)
      return .fromReplace(doc, pos, pos + 1, Slice(.from(updated), openStart: 0, openEnd: node.isLeaf ? 0 : 1))
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    guard let node = doc.nodeAt(pos) else { throw ModelError(.position, "No node at attribute step's position") }
    return AttrStep(pos: pos, attr: attr, value: node.attrs[attr] ?? .null)
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let result = mapping.mapResult(pos, assoc: 1)
    return result.deletedAfter ? nil : AttrStep(pos: result.pos, attr: attr, value: value)
  }

  public func toJSON() -> StepJSON { StepJSON(stepType: "attr", pos: pos, attr: attr, value: value) }
}

/// Set an attribute of the document's top node.
public struct DocAttrStep: Step {
  public let attr: String
  public let value: JSONValue

  public init(attr: String, value: JSONValue) {
    self.attr = attr
    self.value = value
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      var attrs = doc.attrs
      attrs[attr] = value
      return .ok(try doc.type.create(attrs: attrs, content: doc.content, marks: doc.marks))
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    DocAttrStep(attr: attr, value: doc.attrs[attr] ?? .null)
  }

  public func map(_: Mappable) -> (any Step)? { self }

  public func toJSON() -> StepJSON { StepJSON(stepType: "docAttr", attr: attr, value: value) }
}
