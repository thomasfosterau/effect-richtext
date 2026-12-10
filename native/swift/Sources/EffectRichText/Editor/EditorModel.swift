import Foundation

/// An editable document: the document, a selection, the marks for the next typed text, and undo history.
/// Every change is a sequence of steps, so it can be sent to TypeScript (or a server) as step JSON.
///
/// Text edits arrive as a native text view reports them: a range of the `projection`'s text and the string
/// that replaces it.
public struct EditorModel: Sendable {
  public struct Selection: Equatable, Sendable {
    public var anchor: Int
    public var head: Int
    public init(anchor: Int, head: Int) {
      self.anchor = anchor
      self.head = head
    }

    public static func cursor(_ pos: Int) -> Selection { Selection(anchor: pos, head: pos) }
    public var from: Int { Swift.min(anchor, head) }
    public var to: Int { Swift.max(anchor, head) }
    public var isEmpty: Bool { anchor == head }
  }

  /// One undoable change: its steps, their inverses, and the selection before it.
  public struct Change: Sendable {
    public let steps: [any Step]
    let inverses: [any Step]
    let selectionBefore: Selection
    let selectionAfter: Selection
  }

  public let schema: DocumentSchema
  public private(set) var doc: Node
  public var selection: Selection
  /// Marks for the next inserted text, set by toggling a mark with an empty selection.
  public var storedMarks: [Mark]?
  public private(set) var projection: TextProjection
  public private(set) var undoStack: [Change] = []
  public private(set) var redoStack: [Change] = []
  /// Called with each change's steps as it is made, undone (the inverses) or redone.
  public var onSteps: (@Sendable ([any Step]) -> Void)?

  public init(schema: DocumentSchema, doc: Node, selection: Selection? = nil) {
    self.schema = schema
    self.doc = doc
    projection = TextProjection(doc, isHardBreak: EditorModel.hardBreakTest(schema))
    self.selection = selection ?? .cursor(projection.lines.first { $0.isTextblock }?.docStart ?? 0)
  }

  public init(schema: DocumentSchema, json: NodeJSON) throws {
    self.init(schema: schema, doc: try schema.nodeFromJSON(json))
  }

  /// The selection as a range of the projection's text.
  public var textSelection: Range<Int> {
    projection.textOffset(atDoc: selection.from) ..< projection.textOffset(atDoc: selection.to)
  }

  /// Select a range of the projection's text.
  public mutating func selectText(_ range: Range<Int>) {
    let next = Selection(anchor: projection.docPos(atText: range.lowerBound), head: projection.docPos(atText: range.upperBound))
    if next != selection { storedMarks = nil }
    selection = next
  }

  // MARK: Text edits

  /// Replace a range of the projection's text, as a text view edit does. A newline splits the block, U+2028
  /// inserts a hard break. Returns false, changing nothing, when the edit can't be expressed as valid steps
  /// (such as joining blocks at different depths).
  @discardableResult
  public mutating func replaceText(_ range: Range<Int>, with string: String) -> Bool {
    let from = projection.docPos(atText: range.lowerBound)
    let to = projection.docPos(atText: range.upperBound)
    return replace(from: from, to: to, text: string)
  }

  /// Replace the content between two positions with typed text.
  @discardableResult
  public mutating func replace(from: Int, to: Int, text string: String) -> Bool {
    var tr = Transaction(doc: doc)
    var pos = from
    if to > from {
      guard tr.step(ReplaceStep(from: from, to: to, slice: .empty)) else { return false }
    }
    let marks = storedMarks ?? ((try? tr.doc.resolve(pos))?.marks() ?? [])
    let normalized = string.replacingOccurrences(of: "\r\n", with: "\n")
    // Code blocks keep newlines as text; elsewhere a newline splits the block.
    let inCode = (try? tr.doc.resolve(pos))?.parent.type.manifest.code == true
    let lines = inCode ? [Substring(normalized)] : normalized.split(separator: "\n", omittingEmptySubsequences: false)
    for (index, line) in lines.enumerated() {
      if index > 0 {
        guard let split = splitStep(tr.doc, at: pos), tr.step(split.step) else { return false }
        pos = split.cursor
      }
      for (part, piece) in line.split(separator: "\u{2028}", omittingEmptySubsequences: false).enumerated() {
        if part > 0 {
          guard let type = hardBreakType, let node = try? type.create(), tr.step(insertStep(tr.doc, pos, node)) else {
            return false
          }
          pos += 1
        }
        guard !piece.isEmpty else { continue }
        let parent = (try? tr.doc.resolve(pos))?.parent.type
        let allowed = marks.filter { parent?.allowsMarkType($0.type) ?? false }
        guard let node = try? schema.text(String(piece), marks: allowed), tr.step(insertStep(tr.doc, pos, node)) else {
          return false
        }
        pos += node.nodeSize
      }
    }
    guard !tr.steps.isEmpty else { return true }
    commit(tr, selection: .cursor(pos))
    storedMarks = nil
    return true
  }

  // MARK: Marks

  /// Whether a mark of a type covers the selection (or, for a cursor, is active for typing).
  public func isActive(_ type: MarkType) -> Bool {
    if selection.isEmpty {
      let marks = storedMarks ?? ((try? doc.resolve(selection.from))?.marks() ?? [])
      return type.isInSet(marks) != nil
    }
    return doc.rangeHasMark(selection.from, selection.to, type)
  }

  /// Add or remove a mark over the selection, or for the next typed text when the selection is empty.
  @discardableResult
  public mutating func toggleMark(_ type: MarkType, attrs: Attrs? = nil) -> Bool {
    guard let mark = try? type.create(attrs: attrs) else { return false }
    if selection.isEmpty {
      let marks = storedMarks ?? ((try? doc.resolve(selection.from))?.marks() ?? [])
      storedMarks = type.isInSet(marks) != nil ? marks.filter { $0.type !== type } : mark.addToSet(marks)
      return true
    }
    var tr = Transaction(doc: doc)
    let step: any Step = doc.rangeHasMark(selection.from, selection.to, type)
      ? RemoveMarkStep(from: selection.from, to: selection.to, mark: mark)
      : AddMarkStep(from: selection.from, to: selection.to, mark: mark)
    guard tr.step(step) else { return false }
    commit(tr, selection: selection)
    return true
  }

  // MARK: History

  public var canUndo: Bool { !undoStack.isEmpty }
  public var canRedo: Bool { !redoStack.isEmpty }

  @discardableResult
  public mutating func undo() -> Bool {
    guard let change = undoStack.popLast() else { return false }
    var tr = Transaction(doc: doc)
    for step in change.inverses.reversed() {
      guard tr.step(step) else { return false }
    }
    setDoc(tr.doc, selection: change.selectionBefore)
    redoStack.append(change)
    onSteps?(tr.steps)
    return true
  }

  @discardableResult
  public mutating func redo() -> Bool {
    guard let change = redoStack.popLast() else { return false }
    var tr = Transaction(doc: doc)
    for step in change.steps {
      guard tr.step(step) else { return false }
    }
    setDoc(tr.doc, selection: change.selectionAfter)
    undoStack.append(change)
    onSteps?(tr.steps)
    return true
  }

  // MARK: Steps from elsewhere

  /// Apply steps made elsewhere (TypeScript, a collaborator). They don't join the undo history; the selection
  /// is mapped through them.
  @discardableResult
  public mutating func apply(remote steps: [any Step]) -> Bool {
    var tr = Transaction(doc: doc)
    for step in steps {
      guard tr.step(step) else { return false }
    }
    let mapping = Mapping(tr.steps.map { $0.getMap() })
    setDoc(tr.doc, selection: Selection(anchor: mapping.map(selection.anchor), head: mapping.map(selection.head)))
    return true
  }

  // MARK: Internals

  private struct Transaction {
    var doc: Node
    var steps: [any Step] = []
    var inverses: [any Step] = []

    init(doc: Node) { self.doc = doc }

    mutating func step(_ step: any Step) -> Bool {
      guard let next = step.apply(doc).doc, let inverse = try? step.invert(doc) else { return false }
      steps.append(step)
      inverses.append(inverse)
      doc = next
      return true
    }
  }

  private mutating func commit(_ tr: Transaction, selection after: Selection) {
    undoStack.append(Change(steps: tr.steps, inverses: tr.inverses, selectionBefore: selection, selectionAfter: after))
    redoStack.removeAll()
    setDoc(tr.doc, selection: after)
    onSteps?(tr.steps)
  }

  private mutating func setDoc(_ doc: Node, selection: Selection) {
    self.doc = doc
    projection = TextProjection(doc, isHardBreak: EditorModel.hardBreakTest(schema))
    let size = doc.content.size
    self.selection = Selection(anchor: Swift.min(selection.anchor, size), head: Swift.min(selection.head, size))
  }

  private var hardBreakType: NodeType? {
    schema.nodes.values.first { schema.binding($0.name, plays: .hardBreak) != nil } ?? schema.nodes["hard_break"]
  }

  static func hardBreakTest(_ schema: DocumentSchema) -> (NodeType) -> Bool {
    { type in type.name == "hard_break" || schema.binding(type.name, plays: .hardBreak) != nil }
  }

  private func insertStep(_ doc: Node, _ pos: Int, _ node: Node) -> ReplaceStep {
    ReplaceStep(from: pos, to: pos, slice: Slice(.from(node), openStart: 0, openEnd: 0))
  }

  /// Split the textblock at a position: inside a list item, the item; otherwise the block. At the end of a
  /// heading, the new block is the parent's default textblock (a paragraph).
  private func splitStep(_ doc: Node, at pos: Int) -> (step: ReplaceStep, cursor: Int)? {
    guard let rPos = try? doc.resolve(pos), rPos.parent.isTextblock, rPos.depth >= 1 else { return nil }
    let atEnd = rPos.parentOffset == rPos.parent.content.size
    let inItem = rPos.depth >= 2 && isListItem(rPos.node(rPos.depth - 1)) && rPos.index(rPos.depth - 1) == 0
    let depth = inItem ? 2 : 1
    var before = Fragment.empty
    var after = Fragment.empty
    for d in stride(from: rPos.depth, to: rPos.depth - depth, by: -1) {
      let node = rPos.node(d)
      before = .from(node.copy(before))
      var type = node.type
      var attrs = node.attrs
      if d == rPos.depth, atEnd, let fallback = defaultTextblock(rPos.node(d - 1), index: rPos.indexAfter(d - 1)) {
        type = fallback
        attrs = fallback.defaultAttrs ?? [:]
      }
      guard let created = try? type.create(attrs: attrs, content: after) else { return nil }
      after = .from(created)
    }
    let step = ReplaceStep(from: pos, to: pos, slice: Slice(before.append(after), openStart: depth, openEnd: depth), structure: true)
    return (step, pos + 2 * depth)
  }

  private func isListItem(_ node: Node) -> Bool {
    schema.binding(node.type.name, plays: "list_item") != nil || node.type.name == "list_item"
  }

  /// The first textblock type a node allows after an index, if it has no required attributes.
  private func defaultTextblock(_ parent: Node, index: Int) -> NodeType? {
    guard let match = try? parent.contentMatchAt(index) else { return nil }
    return match.nextTypeNames.lazy.compactMap { schema.nodes[$0] }.first { $0.isTextblock && $0.defaultAttrs != nil }
  }
}
