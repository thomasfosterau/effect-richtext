import EffectRichText
import EffectRichTextFixtures
import Foundation
import XCTest

final class EffectRichTextTests: XCTestCase {
  var schema: DocumentSchema!
  var doc: DocNode!
  var renderer: DocumentRenderer!

  override func setUpWithError() throws {
    schema = try DocumentSchema(json: Fixtures.data("manifest"))
    doc = try JSONDecoder().decode(DocNode.self, from: Fixtures.data("doc"))
    renderer = DocumentRenderer(schema: schema)
  }

  var paragraph: (node: DocNode, position: Int) { renderer.children(of: doc, contentStart: 0)[1] }

  func testTheSampleDocumentIsValid() {
    XCTAssertEqual(schema.validate(doc), [])
  }

  func testContentMachinesRejectWhatTheSchemaRejects() {
    XCTAssertFalse(schema.validate(DocNode(type: "doc", content: [])).isEmpty)
    let nested = DocNode(type: "doc", content: [DocNode(type: "paragraph", content: [DocNode(type: "paragraph")])])
    XCTAssertEqual(schema.validate(nested).map(\.message), ["invalid content for paragraph"])
    let listItem = DocNode(type: "doc", content: [DocNode(type: "bullet_list", content: [DocNode(type: "list_item")])])
    XCTAssertEqual(schema.validate(listItem).map(\.path), [[0, 0]])
  }

  func testRolesFromTheManifest() {
    XCTAssertEqual(schema.nodeTypes(playing: .link).map(\.name), ["note_link"])
    XCTAssertNotNil(schema.binding("link", plays: .link))
    XCTAssertEqual(schema.binding("note_link", plays: .link)?.direct, false)
    XCTAssertNil(schema.binding("highlight", plays: .strong))
  }

  func testBlocksClassifyByRoleThenStructure() {
    let kinds = doc.children.map(renderer.classifier.classify)
    XCTAssertEqual(kinds, [
      .heading(level: 1), .paragraph, .blockquote, .bulletList, .codeBlock(language: nil), .table, .container,
      .horizontalRule, .image(src: "https://effect.website/og.png", alt: "Effect")
    ])
  }

  func testInlineContentMapsMarksByRole() throws {
    let text = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    func run(_ substring: String) throws -> AttributedString.Runs.Run {
      let range = try XCTUnwrap(text.range(of: substring))
      return try XCTUnwrap(text[range].runs.first)
    }
    XCTAssertEqual(try run("strong")[DocRolesAttribute.self], ["strong"])
    XCTAssertEqual(try run("emphasised")[DocRolesAttribute.self], ["emphasis"])
    XCTAssertEqual(try run("code")[DocRolesAttribute.self], ["code"])
    #if canImport(Darwin)
    XCTAssertEqual(try run("strong").inlinePresentationIntent, .stronglyEmphasized)
    XCTAssertEqual(try run("emphasised").inlinePresentationIntent, .emphasized)
    XCTAssertEqual(try run("code").inlinePresentationIntent, .code)
    XCTAssertNil(try run("highlight").inlinePresentationIntent)
    #endif
    XCTAssertEqual(try run("link").link, URL(string: "https://effect.website"))
    XCTAssertEqual(try run("highlight")[DocMarksAttribute.self], [DocMark(type: "highlight")])
    XCTAssertNil(try run("highlight")[DocRolesAttribute.self])
    // The note link's projection onto `link` is JavaScript-only: without a native one it is just its label.
    XCTAssertNil(try run("Roles").link)
    XCTAssertEqual(try run("Roles")[DocAtomAttribute.self], "note_link")
    XCTAssertTrue(String(text.characters).contains("\nAfter a hard break."))
  }

  func testANativeProjectionMakesTheNoteLinkALink() throws {
    renderer.roles.projections[.link] = ["note_link": { ["href": .string("/notes/" + ($0["noteId"]?.stringValue ?? ""))] }]
    let text = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    let range = try XCTUnwrap(text.range(of: "Roles"))
    XCTAssertEqual(text[range].runs.first?.link, URL(string: "/notes/abc"))
  }

  func testRenderJSONCarriesViewsNativeCodeCannotProject() throws {
    let rendered = try JSONDecoder().decode(DocNode.self, from: Fixtures.data("doc.render"))
    XCTAssertEqual(schema.validate(rendered), [])
    let paragraph = renderer.children(of: rendered, contentStart: 0)[1]
    let text = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    let range = try XCTUnwrap(text.range(of: "Roles"))
    XCTAssertEqual(text[range].runs.first?.link, URL(string: "/notes/abc"))
    XCTAssertEqual(paragraph.node.children.first { $0.type == "note_link" }?.roles?["link"]?["title"], .string("Roles"))
  }

  func testRunsCarryDocumentPositions() throws {
    // doc content starts at 0; the heading's 23 characters make it 25 long.
    XCTAssertEqual(paragraph.position, 25)
    let text = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    XCTAssertEqual(text.runs.first?[DocPositionAttribute.self], 26)
    XCTAssertEqual(EditBridge.position(in: text, characterOffset: 7, preferEnd: true), 33) // after "Plain, "
  }

  func testAnEditBecomesAReplaceStep() throws {
    let old = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    var new = old
    // Type "very " before "strong": it is inserted at 33 and takes no marks (the text before is plain).
    let range = try XCTUnwrap(new.range(of: "strong"))
    new.insert(AttributedString("very "), at: range.lowerBound)
    XCTAssertEqual(
      EditBridge.step(old: old, new: new),
      ReplaceStepJSON(from: 33, to: 33, slice: .init(content: [DocNode(type: "text", text: "very ")]))
    )
    // Deleting the note link's placeholder deletes the atom.
    var deleted = old
    deleted.removeSubrange(try XCTUnwrap(deleted.range(of: "Roles")))
    let step = try XCTUnwrap(EditBridge.step(old: old, new: deleted))
    XCTAssertEqual(step.to - step.from, 1)
    XCTAssertNil(step.slice)
  }

  func testPositionsCountUTF16LikeJavaScript() {
    let block = DocNode(type: "paragraph", content: [DocNode(type: "text", text: "👍 ok")])
    XCTAssertEqual(block.nodeSize(in: schema), 2 + 5)
    let text = renderer.inline.render(block, contentStart: 1)
    XCTAssertEqual(EditBridge.position(in: text, characterOffset: 1, preferEnd: true), 3)
  }
}
