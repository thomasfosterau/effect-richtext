import Foundation

/// A mark (a piece of inline formatting such as emphasis or a link) with its attributes.
public struct Mark: Sendable, CustomStringConvertible {
  public let type: MarkType
  public let attrs: Attrs

  public init(type: MarkType, attrs: Attrs) {
    self.type = type
    self.attrs = attrs
  }

  public var description: String { type.name }

  public func eq(_ other: Mark) -> Bool { type === other.type && attrs == other.attrs }

  /// The set with this mark added: replacing a mark it excludes, kept out if a mark in the set excludes it,
  /// and placed by rank.
  public func addToSet(_ set: [Mark]) -> [Mark] {
    var copy: [Mark]?
    var placed = false
    for (index, other) in set.enumerated() {
      if eq(other) { return set }
      if type.excludes(other.type) {
        if copy == nil { copy = Array(set[..<index]) }
      } else if other.type.excludes(type) {
        return set
      } else {
        if !placed, other.type.rank > type.rank {
          if copy == nil { copy = Array(set[..<index]) }
          copy!.append(self)
          placed = true
        }
        copy?.append(other)
      }
    }
    var result = copy ?? set
    if !placed { result.append(self) }
    return result
  }

  public func removeFromSet(_ set: [Mark]) -> [Mark] {
    guard let index = set.firstIndex(where: eq) else { return set }
    var copy = set
    copy.remove(at: index)
    return copy
  }

  public func isInSet(_ set: [Mark]) -> Bool { set.contains(where: eq) }

  public func toJSON() -> MarkJSON {
    MarkJSON(type: type.name, attrs: attrs.isEmpty ? nil : attrs)
  }

  public static func sameSet(_ a: [Mark], _ b: [Mark]) -> Bool {
    a.count == b.count && zip(a, b).allSatisfy { $0.eq($1) }
  }

  /// A mark set sorted by rank.
  public static func setFrom(_ marks: [Mark]) -> [Mark] {
    marks.count < 2 ? marks : marks.sorted { $0.type.rank < $1.type.rank }
  }
}
