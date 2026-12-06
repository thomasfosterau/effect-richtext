import Foundation

/// A step in effect-richtext's (ProseMirror's) step JSON, as `Step.fromJSON` reads it.
public struct ReplaceStepJSON: Codable, Equatable, Sendable {
  public struct Slice: Codable, Equatable, Sendable {
    public var content: [DocNode]
    public init(content: [DocNode]) { self.content = content }
  }

  public var stepType = "replace"
  public var from: Int
  public var to: Int
  public var slice: Slice?

  public init(from: Int, to: Int, slice: Slice?) {
    self.from = from
    self.to = to
    self.slice = slice
  }
}

/// Turns an edit of one rendered textblock (old and new `AttributedString`) into a replace step, so a
/// native text view can edit while the TypeScript core (or a port of it) stays the source of truth.
///
/// Prototype limits: one contiguous change per call; inserted text takes the marks of the text before it;
/// a newline is inserted as text rather than splitting the block.
public enum EditBridge {
  public static func step(old: AttributedString, new: AttributedString) -> ReplaceStepJSON? {
    let before = Array(old.characters)
    let after = Array(new.characters)
    guard before != after else { return nil }
    var prefix = 0
    while prefix < before.count, prefix < after.count, before[prefix] == after[prefix] { prefix += 1 }
    var suffix = 0
    while suffix < before.count - prefix, suffix < after.count - prefix,
          before[before.count - 1 - suffix] == after[after.count - 1 - suffix] { suffix += 1 }

    let from = position(in: old, characterOffset: prefix, preferEnd: true)
    let to = position(in: old, characterOffset: before.count - suffix, preferEnd: false)
    guard let from, let to else { return nil }
    let inserted = String(after[prefix ..< after.count - suffix])
    guard !inserted.isEmpty else { return ReplaceStepJSON(from: from, to: to, slice: nil) }
    let marks = marks(in: old, before: prefix)
    let text = DocNode(type: "text", marks: marks.isEmpty ? nil : marks, text: inserted)
    return ReplaceStepJSON(from: from, to: to, slice: .init(content: [text]))
  }

  /// The document position at a character offset of a rendered textblock. Inside an atom's placeholder,
  /// `preferEnd` picks the position after the atom rather than before it.
  public static func position(in rendered: AttributedString, characterOffset: Int, preferEnd: Bool) -> Int? {
    var remaining = characterOffset
    var last: Int?
    for run in rendered.runs {
      guard let start = run[DocPositionAttribute.self] else { return nil }
      let characters = rendered[run.range].characters
      let count = characters.count
      if run[DocAtomAttribute.self] != nil {
        if remaining == 0 { return start }
        if remaining < count { return preferEnd ? start + 1 : start }
        last = start + 1
      } else {
        if remaining <= count {
          return start + String(characters.prefix(remaining)).utf16.count
        }
        last = start + String(characters).utf16.count
      }
      remaining -= count
    }
    return remaining == 0 ? last : nil
  }

  private static func marks(in rendered: AttributedString, before offset: Int) -> [DocMark] {
    guard offset > 0 else { return [] }
    let index = rendered.characters.index(rendered.startIndex, offsetBy: offset - 1)
    let marks = rendered[index ..< rendered.characters.index(after: index)].runs.first?[DocMarksAttribute.self] ?? []
    // Role views are render-only; steps carry stored JSON.
    return marks.map { DocMark(type: $0.type, attrs: $0.attrs) }
  }
}
