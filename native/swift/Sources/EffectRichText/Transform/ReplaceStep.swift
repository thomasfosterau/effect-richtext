import Foundation

/// Replace the range between two positions with a slice. A `structure` step fails rather than delete content.
public struct ReplaceStep: Step {
  public let from: Int
  public let to: Int
  public let slice: Slice
  public let structure: Bool

  public init(from: Int, to: Int, slice: Slice, structure: Bool = false) {
    self.from = from
    self.to = to
    self.slice = slice
    self.structure = structure
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      if structure, try contentBetween(doc, from, to) { return .fail("Structure replace would overwrite content") }
      return .fromReplace(doc, from, to, slice)
    }
  }

  public func getMap() -> StepMap { StepMap([from, to - from, slice.size]) }

  public func invert(_ doc: Node) throws -> any Step {
    ReplaceStep(from: from, to: from + slice.size, slice: try doc.slice(from, to))
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let to = mapping.mapResult(self.to, assoc: -1)
    let from = mapping.mapResult(self.from, assoc: 1)
    if from.deletedAcross, to.deletedAcross { return nil }
    return ReplaceStep(from: from.pos, to: Swift.max(from.pos, to.pos), slice: slice, structure: structure)
  }

  public func toJSON() -> StepJSON {
    StepJSON(
      stepType: "replace", from: from, to: to, slice: slice.size != 0 ? slice.toJSON() : nil,
      structure: structure ? true : nil
    )
  }
}

/// Replace the range between `from` and `to`, keeping the content between `gapFrom` and `gapTo` and inserting it
/// into the slice at `insert`: how wrapping and lifting work.
public struct ReplaceAroundStep: Step {
  public let from: Int
  public let to: Int
  public let gapFrom: Int
  public let gapTo: Int
  public let slice: Slice
  public let insert: Int
  public let structure: Bool

  public init(from: Int, to: Int, gapFrom: Int, gapTo: Int, slice: Slice, insert: Int, structure: Bool = false) {
    self.from = from
    self.to = to
    self.gapFrom = gapFrom
    self.gapTo = gapTo
    self.slice = slice
    self.insert = insert
    self.structure = structure
  }

  public func apply(_ doc: Node) -> StepResult {
    StepResult.catching {
      if structure, try contentBetween(doc, from, gapFrom) || contentBetween(doc, gapTo, to) {
        return .fail("Structure gap-replace would overwrite content")
      }
      let gap = try doc.slice(gapFrom, gapTo)
      if gap.openStart != 0 || gap.openEnd != 0 { return .fail("Gap is not a flat range") }
      guard let inserted = slice.insertAt(insert, gap.content) else { return .fail("Content does not fit in gap") }
      return .fromReplace(doc, from, to, inserted)
    }
  }

  public func getMap() -> StepMap {
    StepMap([from, gapFrom - from, insert, gapTo, to - gapTo, slice.size - insert])
  }

  public func invert(_ doc: Node) throws -> any Step {
    let gap = gapTo - gapFrom
    return ReplaceAroundStep(
      from: from, to: from + slice.size + gap, gapFrom: from + insert, gapTo: from + insert + gap,
      slice: try doc.slice(from, to).removeBetween(gapFrom - from, gapTo - from),
      insert: gapFrom - from, structure: structure
    )
  }

  public func map(_ mapping: Mappable) -> (any Step)? {
    let from = mapping.mapResult(self.from, assoc: 1)
    let to = mapping.mapResult(self.to, assoc: -1)
    let gapFrom = self.from == self.gapFrom ? from.pos : mapping.map(self.gapFrom, assoc: -1)
    let gapTo = self.to == self.gapTo ? to.pos : mapping.map(self.gapTo, assoc: 1)
    if (from.deletedAcross && to.deletedAcross) || gapFrom < from.pos || gapTo > to.pos || gapFrom > gapTo {
      return nil
    }
    return ReplaceAroundStep(
      from: from.pos, to: to.pos, gapFrom: gapFrom, gapTo: gapTo, slice: slice, insert: insert, structure: structure
    )
  }

  public func toJSON() -> StepJSON {
    StepJSON(
      stepType: "replaceAround", from: from, to: to, gapFrom: gapFrom, gapTo: gapTo, insert: insert,
      slice: slice.size != 0 ? slice.toJSON() : nil, structure: structure ? true : nil
    )
  }
}

/// Whether the range between two positions holds content, as opposed to only node boundaries.
private func contentBetween(_ doc: Node, _ from: Int, _ to: Int) throws -> Bool {
  let rFrom = try doc.resolve(from)
  var dist = to - from
  var depth = rFrom.depth
  while dist > 0, depth > 0, rFrom.indexAfter(depth) == rFrom.node(depth).childCount {
    depth -= 1
    dist -= 1
  }
  if dist > 0 {
    var next = rFrom.node(depth).maybeChild(rFrom.indexAfter(depth))
    while dist > 0 {
      guard let node = next, !node.isLeaf else { return true }
      next = node.firstChild
      dist -= 1
    }
  }
  return false
}
