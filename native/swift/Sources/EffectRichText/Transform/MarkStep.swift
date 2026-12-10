import Foundation

/// Add a mark to the inline content between two positions, where the parent allows it.
public struct AddMarkStep: Step {
  public let from: Int
  public let to: Int
  public let mark: Mark

  public init(from: Int, to: Int, mark: Mark) {
    self.from = from
    self.to = to
    self.mark = mark
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      let rFrom = try doc.resolve(from)
      return try replaceMarked(doc, from, to, rFrom.node(rFrom.sharedDepth(to))) { node, parent in
        !node.isAtom || !parent.type.allowsMarkType(mark.type) ? node : node.mark(mark.addToSet(node.marks))
      }
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    invertSteps(doc, from, to) { node, from, to, steps in
      let added = mark.addToSet(node.marks)
      if Mark.sameSet(added, node.marks) { return }
      pushMarkStep(remove: true, from, to, mark, &steps)
      for other in node.marks where !other.isInSet(added) { pushMarkStep(remove: false, from, to, other, &steps) }
    }
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    mapMarkRange(mapping, from, to).map { AddMarkStep(from: $0.0, to: $0.1, mark: mark) }
  }

  public func toJSON() -> StepJSON { StepJSON(stepType: "addMark", from: from, to: to, mark: mark.toJSON()) }
}

/// Remove a mark from the inline content between two positions.
public struct RemoveMarkStep: Step {
  public let from: Int
  public let to: Int
  public let mark: Mark

  public init(from: Int, to: Int, mark: Mark) {
    self.from = from
    self.to = to
    self.mark = mark
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      try replaceMarked(doc, from, to, doc) { node, _ in node.mark(mark.removeFromSet(node.marks)) }
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    invertSteps(doc, from, to) { node, from, to, steps in
      if mark.isInSet(node.marks) { pushMarkStep(remove: false, from, to, mark, &steps) }
    }
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    mapMarkRange(mapping, from, to).map { RemoveMarkStep(from: $0.0, to: $0.1, mark: mark) }
  }

  public func toJSON() -> StepJSON { StepJSON(stepType: "removeMark", from: from, to: to, mark: mark.toJSON()) }
}

/// Mark steps applied as one: the inverse of a mark step that touched several differently marked ranges.
public struct MarkSetStep: Step {
  public let steps: [any Step]

  public init(steps: [any Step]) {
    self.steps = steps
  }

  public func apply(_ doc: Node) -> StepResult {
    steps.reduce(StepResult.ok(doc)) { result, step in result.doc.map { step.apply($0) } ?? result }
  }

  public func invert(_ doc: Node) throws -> any Step {
    MarkSetStep(steps: try steps.map { try $0.invert(doc) })
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let mapped = steps.compactMap { $0.map(mapping) }
    return mapped.isEmpty ? nil : MarkSetStep(steps: mapped)
  }

  public func toJSON() -> StepJSON {
    var json = StepJSON(stepType: "markSet")
    json.steps = steps.map { $0.toJSON() }
    return json
  }
}

/// Add a mark to the node at a position.
public struct AddNodeMarkStep: Step {
  public let pos: Int
  public let mark: Mark

  public init(pos: Int, mark: Mark) {
    self.pos = pos
    self.mark = mark
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      guard let node = doc.nodeAt(pos) else { return .fail("No node at mark step's position") }
      let updated = try node.type.create(attrs: node.attrs, marks: mark.addToSet(node.marks))
      return .fromReplace(doc, pos, pos + 1, Slice(.from(updated), openStart: 0, openEnd: node.isLeaf ? 0 : 1))
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    if let node = doc.nodeAt(pos) {
      let newSet = mark.addToSet(node.marks)
      if newSet.count == node.marks.count {
        let replaced = node.marks.first { !$0.isInSet(newSet) }
        return AddNodeMarkStep(pos: pos, mark: replaced ?? mark)
      }
    }
    return RemoveNodeMarkStep(pos: pos, mark: mark)
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let result = mapping.mapResult(pos, assoc: 1)
    return result.deletedAfter ? nil : AddNodeMarkStep(pos: result.pos, mark: mark)
  }

  public func toJSON() -> StepJSON { StepJSON(stepType: "addNodeMark", mark: mark.toJSON(), pos: pos) }
}

/// Remove a mark from the node at a position.
public struct RemoveNodeMarkStep: Step {
  public let pos: Int
  public let mark: Mark

  public init(pos: Int, mark: Mark) {
    self.pos = pos
    self.mark = mark
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      guard let node = doc.nodeAt(pos) else { return .fail("No node at mark step's position") }
      let updated = try node.type.create(attrs: node.attrs, marks: mark.removeFromSet(node.marks))
      return .fromReplace(doc, pos, pos + 1, Slice(.from(updated), openStart: 0, openEnd: node.isLeaf ? 0 : 1))
    }
  }

  public func invert(_ doc: Node) throws -> any Step {
    guard let node = doc.nodeAt(pos), mark.isInSet(node.marks) else { return self }
    return AddNodeMarkStep(pos: pos, mark: mark)
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let result = mapping.mapResult(pos, assoc: 1)
    return result.deletedAfter ? nil : RemoveNodeMarkStep(pos: result.pos, mark: mark)
  }

  public func toJSON() -> StepJSON { StepJSON(stepType: "removeNodeMark", mark: mark.toJSON(), pos: pos) }
}

private func mapFragment(_ fragment: Fragment, _ parent: Node, _ transform: (Node, Node) -> Node) -> Fragment {
  Fragment.fromArray(fragment.content.map { node in
    let child = node.content.size > 0 ? node.copy(mapFragment(node.content, node, transform)) : node
    return child.isInline ? transform(child, parent) : child
  })
}

private func replaceMarked(
  _ doc: Node, _ from: Int, _ to: Int, _ parent: Node, _ transform: (Node, Node) -> Node
) throws -> StepResult {
  let old = try doc.slice(from, to)
  let slice = Slice(mapFragment(old.content, parent, transform), openStart: old.openStart, openEnd: old.openEnd)
  return .fromReplace(doc, from, to, slice)
}

private func invertSteps(
  _ doc: Node, _ from: Int, _ to: Int, _ visit: (Node, Int, Int, inout [any Step]) -> Void
) -> any Step {
  var steps: [any Step] = []
  doc.nodesBetween(from, to) { node, pos, _, _ in
    if node.isInline, node.isAtom { visit(node, Swift.max(from, pos), Swift.min(to, pos + node.nodeSize), &steps) }
    return true
  }
  return steps.count == 1 ? steps[0] : MarkSetStep(steps: steps)
}

/// Add a mark step, extending the last one when it is the same kind, for the same mark, and ends at `from`.
private func pushMarkStep(remove: Bool, _ from: Int, _ to: Int, _ mark: Mark, _ steps: inout [any Step]) {
  if remove, let last = steps.last as? RemoveMarkStep, last.to == from, last.mark.eq(mark) {
    steps[steps.count - 1] = RemoveMarkStep(from: last.from, to: to, mark: mark)
  } else if !remove, let last = steps.last as? AddMarkStep, last.to == from, last.mark.eq(mark) {
    steps[steps.count - 1] = AddMarkStep(from: last.from, to: to, mark: mark)
  } else {
    steps.append(remove ? RemoveMarkStep(from: from, to: to, mark: mark) : AddMarkStep(from: from, to: to, mark: mark))
  }
}

private func mapMarkRange(_ mapping: Mappable, _ from: Int, _ to: Int) -> (Int, Int)? {
  let mappedFrom = mapping.map(from, assoc: 1)
  let mappedTo = mapping.map(to, assoc: -1)
  return mappedFrom >= mappedTo ? nil : (mappedFrom, mappedTo)
}
