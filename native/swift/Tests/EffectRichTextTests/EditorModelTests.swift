import EffectRichText
import EffectRichTextFixtures
import Foundation
import XCTest

final class EditorModelTests: XCTestCase {
  var schema: DocumentSchema!
  var json: NodeJSON!
  var model: EditorModel!

  override func setUpWithError() throws {
    schema = try DocumentSchema(json: Fixtures.data("manifest"))
    json = try JSONDecoder().decode(NodeJSON.self, from: Fixtures.data("doc"))
    model = try EditorModel(schema: schema, json: json)
  }

  func offset(of string: String) throws -> Int {
    let range = try XCTUnwrap(model.projection.text.range(of: string))
    return model.projection.text.utf16.distance(from: model.projection.text.startIndex, to: range.lowerBound)
  }

  func blockTypes() -> [String] { model.doc.children.map(\.type.name) }

  func testTheProjectionMapsEveryTextblockPositionBothWays() {
    let projection = model.projection
    XCTAssertTrue(projection.text.hasPrefix("Effect Rich Text on iOS\nPlain, strong"))
    XCTAssertEqual(projection.text.utf16.count, projection.length)
    for line in projection.lines where line.isTextblock {
      for offset in line.textStart ... line.textEnd {
        XCTAssertEqual(projection.textOffset(atDoc: projection.docPos(atText: offset)), offset)
      }
    }
    // The first line is the heading's content, which starts at position 1.
    XCTAssertEqual(projection.docPos(atText: 0), 1)
  }

  func testTypingInsertsTextWithTheMarksAround() throws {
    let at = try offset(of: "trong,") // inside "strong", which is bold
    XCTAssertTrue(model.replaceText(at ..< at, with: "xx"))
    XCTAssertTrue(model.projection.text.contains("Plain, sxxtrong,"))
    let rPos = try model.doc.resolve(model.selection.head)
    XCTAssertEqual(rPos.nodeBefore?.marks.map(\.type.name), ["strong"])
    XCTAssertEqual(model.textSelection, at + 2 ..< at + 2)
  }

  func testUndoAndRedoRestoreTheDocument() throws {
    let at = try offset(of: "Plain")
    model.replaceText(at ..< at + 5, with: "Simple")
    let edited = model.doc.toJSON()
    XCTAssertTrue(model.undo())
    XCTAssertEqual(model.doc.toJSON(), json)
    XCTAssertTrue(model.redo())
    XCTAssertEqual(model.doc.toJSON(), edited)
  }

  func testEnterSplitsABlockAndDeletingTheNewlineJoinsIt() throws {
    let at = try offset(of: ", emphasised")
    XCTAssertTrue(model.replaceText(at ..< at, with: "\n"))
    XCTAssertEqual(Array(blockTypes().prefix(3)), ["heading", "paragraph", "paragraph"])
    XCTAssertEqual(try model.doc.child(2).textContent.prefix(5), ", emp")
    let newline = try offset(of: "\n, emphasised")
    XCTAssertTrue(model.replaceText(newline ..< newline + 1, with: ""))
    XCTAssertEqual(model.doc.toJSON(), json)
  }

  func testEnterAtTheEndOfAHeadingStartsAParagraph() throws {
    let end = try offset(of: "\nPlain")
    XCTAssertTrue(model.replaceText(end ..< end, with: "\nNext"))
    XCTAssertEqual(Array(blockTypes().prefix(3)), ["heading", "paragraph", "paragraph"])
    XCTAssertEqual(try model.doc.child(1).textContent, "Next")
  }

  func testEnterInAListItemSplitsTheItem() throws {
    let list = try XCTUnwrap(model.doc.children.first { $0.type.name == "bullet_list" })
    let items = list.childCount
    let at = try offset(of: "One") + 2
    XCTAssertTrue(model.replaceText(at ..< at, with: "\n"))
    let after = try XCTUnwrap(model.doc.children.first { $0.type.name == "bullet_list" })
    XCTAssertEqual(after.childCount, items + 1)
    XCTAssertEqual(try after.child(0).textContent, "On")
    XCTAssertEqual(try after.child(1).textContent, "e")
  }

  func testEnterInACodeBlockInsertsANewline() throws {
    let at = try offset(of: "const x")
    XCTAssertTrue(model.replaceText(at ..< at, with: "\n"))
    XCTAssertTrue(model.doc.children.contains { $0.textContent == "\nconst x = 1\nconsole.log(x)" })
  }

  func testTogglingAMarkOverTheSelection() throws {
    let strong = try XCTUnwrap(schema.marks["strong"])
    let at = try offset(of: "Plain")
    model.selectText(at ..< at + 5)
    XCTAssertFalse(model.isActive(strong))
    XCTAssertTrue(model.toggleMark(strong))
    XCTAssertTrue(model.isActive(strong))
    XCTAssertTrue(model.toggleMark(strong))
    XCTAssertEqual(model.doc.toJSON(), json)
  }

  func testAMarkToggledAtTheCursorAppliesToTypedText() throws {
    let em = try XCTUnwrap(schema.marks["em"])
    let at = try offset(of: "Plain")
    model.selectText(at ..< at)
    model.toggleMark(em)
    XCTAssertTrue(model.isActive(em))
    model.replaceText(at ..< at, with: "So")
    let typed = try XCTUnwrap(try model.doc.resolve(model.selection.head).nodeBefore)
    XCTAssertEqual(typed.text, "So")
    XCTAssertEqual(typed.marks.map(\.type.name), ["em"])
  }

  func testStepsReplayFromTheirJSON() throws {
    let recorder = StepRecorder()
    model.onSteps = { steps in recorder.append(steps.map { $0.toJSON() }) }
    let at = try offset(of: "Plain")
    model.replaceText(at ..< at + 5, with: "One\nTwo")
    model.selectText(at ..< at + 3)
    model.toggleMark(try XCTUnwrap(schema.marks["strong"]))
    var doc = try schema.nodeFromJSON(json)
    for step in recorder.steps {
      doc = try XCTUnwrap(try schema.stepFromJSON(step).apply(doc).doc)
    }
    XCTAssertEqual(doc.toJSON(), model.doc.toJSON())
  }

  func testAnEditThatCannotBeExpressedChangesNothing() throws {
    // Joining the paragraph in the blockquote to the list item text needs the replace fitter, which isn't ported.
    let start = try offset(of: "A quote.")
    let end = try offset(of: "One")
    XCTAssertFalse(model.replaceText(start ..< end, with: ""))
    XCTAssertEqual(model.doc.toJSON(), json)
  }
}

final class StepRecorder: @unchecked Sendable {
  private let lock = NSLock()
  private var recorded: [StepJSON] = []
  var steps: [StepJSON] {
    lock.lock()
    defer { lock.unlock() }
    return recorded
  }

  func append(_ steps: [StepJSON]) {
    lock.lock()
    defer { lock.unlock() }
    recorded += steps
  }
}

final class TextDiffTests: XCTestCase {
  func testTheChangeKeepsTheCommonPrefixAndSuffix() throws {
    let change = try XCTUnwrap(TextDiff.change(from: "Plain text", to: "Plain new text"))
    XCTAssertEqual(change.range, 6 ..< 6)
    XCTAssertEqual(change.replacement, "new ")
    XCTAssertNil(TextDiff.change(from: "same", to: "same"))
  }

  func testTheChangeNeverSplitsASurrogatePair() throws {
    // 👍 and 👎 share their lead surrogate; the change must replace the whole pair.
    let change = try XCTUnwrap(TextDiff.change(from: "a👍b", to: "a👎b"))
    XCTAssertEqual(change.range, 1 ..< 3)
    XCTAssertEqual(change.replacement, "👎")
  }
}
