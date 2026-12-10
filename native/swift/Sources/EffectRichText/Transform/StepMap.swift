import Foundation

/// Something that maps document positions through changes: a `StepMap` or a `Mapping`.
public protocol Mappable {
  func map(_ pos: Int, assoc: Int) -> Int
  func mapResult(_ pos: Int, assoc: Int) -> MapResult
}

extension Mappable {
  public func map(_ pos: Int) -> Int { map(pos, assoc: 1) }
  public func mapResult(_ pos: Int) -> MapResult { mapResult(pos, assoc: 1) }
}

/// A mapped position, with what was deleted around it.
public struct MapResult: Equatable, Sendable {
  public static let deletedBeforeBit = 1
  public static let deletedAfterBit = 2
  public static let deletedAcrossBit = 4
  public static let deletedSideBit = 8

  public let pos: Int
  /// The deletion bits, as effect-richtext's `MapResult.delInfo` holds them.
  public let delInfo: Int
  let recover: Int?

  /// Whether the content at the position's side (by `assoc`) was deleted.
  public var deleted: Bool { delInfo & Self.deletedSideBit > 0 }
  public var deletedBefore: Bool { delInfo & (Self.deletedBeforeBit | Self.deletedAcrossBit) > 0 }
  public var deletedAfter: Bool { delInfo & (Self.deletedAfterBit | Self.deletedAcrossBit) > 0 }
  public var deletedAcross: Bool { delInfo & Self.deletedAcrossBit > 0 }
}

private let factor16 = 1 << 16

/// The position changes a step makes: triples of start, old size and new size.
public struct StepMap: Mappable, Equatable, Sendable {
  public let ranges: [Int]
  public let inverted: Bool

  public init(_ ranges: [Int], inverted: Bool = false) {
    self.ranges = ranges
    self.inverted = inverted
  }

  public static let empty = StepMap([])

  /// A map that shifts every position by `n`.
  public static func offset(_ n: Int) -> StepMap {
    n == 0 ? .empty : StepMap(n < 0 ? [0, -n, 0] : [0, 0, n])
  }

  func recover(_ value: Int) -> Int {
    let index = value & 0xFFFF
    let offset = (value - index) / factor16
    var diff = 0
    if !inverted {
      for i in 0 ..< index { diff += ranges[i * 3 + 2] - ranges[i * 3 + 1] }
    }
    return ranges[index * 3] + diff + offset
  }

  public func map(_ pos: Int, assoc: Int) -> Int { mapResult(pos, assoc: assoc).pos }

  public func mapResult(_ pos: Int, assoc: Int) -> MapResult {
    var diff = 0
    let oldIndex = inverted ? 2 : 1
    let newIndex = inverted ? 1 : 2
    var i = 0
    while i < ranges.count {
      let start = ranges[i] - (inverted ? diff : 0)
      if start > pos { break }
      let oldSize = ranges[i + oldIndex]
      let newSize = ranges[i + newIndex]
      let end = start + oldSize
      if pos <= end {
        let side = oldSize == 0 ? assoc : pos == start ? -1 : pos == end ? 1 : assoc
        let result = start + diff + (side < 0 ? 0 : newSize)
        let recover: Int? = pos == (assoc < 0 ? start : end) ? nil : i / 3 + (pos - start) * factor16
        var del = 0
        if oldSize > 0 {
          del |= pos == start ? MapResult.deletedAfterBit : pos == end ? MapResult.deletedBeforeBit : MapResult.deletedAcrossBit
          if assoc < 0 ? pos != start : pos != end { del |= MapResult.deletedSideBit }
        }
        return MapResult(pos: result, delInfo: del, recover: recover)
      }
      diff += newSize - oldSize
      i += 3
    }
    return MapResult(pos: pos + diff, delInfo: 0, recover: nil)
  }

  /// Call `visit` with the old and new start and end of each changed range.
  public func forEach(_ visit: (Int, Int, Int, Int) -> Void) {
    let oldIndex = inverted ? 2 : 1
    let newIndex = inverted ? 1 : 2
    var diff = 0
    for i in stride(from: 0, to: ranges.count, by: 3) {
      let start = ranges[i]
      let oldStart = start - (inverted ? diff : 0)
      let newStart = start + (inverted ? 0 : diff)
      let oldSize = ranges[i + oldIndex]
      let newSize = ranges[i + newIndex]
      visit(oldStart, oldStart + oldSize, newStart, newStart + newSize)
      diff += newSize - oldSize
    }
  }

  public func invert() -> StepMap { StepMap(ranges, inverted: !inverted) }
}

/// A sequence of step maps, with mirror pairs so positions deleted and restored map back.
public struct Mapping: Mappable, Sendable {
  public private(set) var maps: [StepMap]
  private var mirror: [Int] = []

  public init(_ maps: [StepMap] = []) {
    self.maps = maps
  }

  public mutating func appendMap(_ map: StepMap, mirrors: Int? = nil) {
    maps.append(map)
    if let mirrors { setMirror(maps.count - 1, mirrors) }
  }

  public mutating func appendMapping(_ mapping: Mapping) {
    let startSize = maps.count
    for (i, map) in mapping.maps.enumerated() {
      let mirror = mapping.getMirror(i)
      appendMap(map, mirrors: mirror.flatMap { $0 < i ? startSize + $0 : nil })
    }
  }

  public func getMirror(_ n: Int) -> Int? {
    guard let i = mirror.firstIndex(of: n) else { return nil }
    return mirror[i + (i % 2 == 1 ? -1 : 1)]
  }

  public mutating func setMirror(_ n: Int, _ m: Int) { mirror += [n, m] }

  public mutating func appendMappingInverted(_ mapping: Mapping) {
    let totalSize = maps.count + mapping.maps.count
    for i in stride(from: mapping.maps.count - 1, through: 0, by: -1) {
      let mirror = mapping.getMirror(i)
      appendMap(mapping.maps[i].invert(), mirrors: mirror.flatMap { $0 > i ? totalSize - $0 - 1 : nil })
    }
  }

  public func invert() -> Mapping {
    var inverse = Mapping()
    inverse.appendMappingInverted(self)
    return inverse
  }

  public func map(_ pos: Int, assoc: Int) -> Int { mapResult(pos, assoc: assoc).pos }

  public func mapResult(_ pos: Int, assoc: Int) -> MapResult {
    var pos = pos
    var delInfo = 0
    var i = 0
    while i < maps.count {
      let result = maps[i].mapResult(pos, assoc: assoc)
      if let recover = result.recover, let corr = getMirror(i), corr > i, corr < maps.count {
        i = corr
        pos = maps[i].recover(recover)
        i += 1
        continue
      }
      delInfo |= result.delInfo
      pos = result.pos
      i += 1
    }
    return MapResult(pos: pos, delInfo: delInfo, recover: nil)
  }
}
