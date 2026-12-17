import EffectRichText
import EffectRichTextFixtures
import Foundation
import XCTest

final class EffectRichTextTests: XCTestCase {
  var schema: DocumentSchema!
  var doc: NodeJSON!
  var renderer: DocumentRenderer!

  override func setUpWithError() throws {
    schema = try DocumentSchema(json: Fixtures.data("manifest"))
    doc = try JSONDecoder().decode(NodeJSON.self, from: Fixtures.data("doc"))
    renderer = DocumentRenderer(schema: schema)
  }

  var paragraph: (node: NodeJSON, position: Int) { renderer.children(of: doc, contentStart: 0)[1] }

  func testTheSampleDocumentIsValid() {
    XCTAssertEqual(schema.validate(doc), [])
  }

  func testContentMachinesRejectWhatTheSchemaRejects() {
    XCTAssertFalse(schema.validate(NodeJSON(type: "doc", content: [])).isEmpty)
    let nested = NodeJSON(type: "doc", content: [NodeJSON(type: "paragraph", content: [NodeJSON(type: "paragraph")])])
    XCTAssertEqual(schema.validate(nested).map(\.message), ["invalid content for paragraph"])
    let listItem = NodeJSON(type: "doc", content: [NodeJSON(type: "bullet_list", content: [NodeJSON(type: "list_item")])])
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
    XCTAssertEqual(try run("highlight")[DocMarksAttribute.self], [MarkJSON(type: "highlight")])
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
    let rendered = try JSONDecoder().decode(NodeJSON.self, from: Fixtures.data("doc.render"))
    XCTAssertEqual(schema.validate(rendered), [])
    let paragraph = renderer.children(of: rendered, contentStart: 0)[1]
    let text = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    let range = try XCTUnwrap(text.range(of: "Roles"))
    XCTAssertEqual(text[range].runs.first?.link, URL(string: "/notes/abc"))
    XCTAssertEqual(paragraph.node.children.first { $0.type == "note_link" }?.roles?["link"]?["title"], .string("Roles"))
  }

  func testALinkOutsideThePolicyRendersAsPlainText() throws {
    func linked(_ href: String) -> NodeJSON {
      NodeJSON(type: "text", marks: [MarkJSON(type: "link", attrs: ["href": .string(href)])], text: href)
    }
    let hrefs = ["javascript:alert(1)", " JaVa\tscript:alert(1)", "file:///etc/passwd", "sms:1", "/notes/a"]
    let paragraph = NodeJSON(type: "paragraph", content: hrefs.map(linked))
    func links(_ inline: InlineRenderer) -> [URL] {
      inline.render(paragraph).runs.compactMap(\.link)
    }
    XCTAssertEqual(links(renderer.inline), [URL(string: "/notes/a")!])
    var widened = renderer.inline
    widened.linkPolicy = UrlPolicy.links.with("sms")
    XCTAssertEqual(links(widened), [URL(string: "sms:1")!, URL(string: "/notes/a")!])
  }

  func testUrlPolicyReadsSchemesAsBrowsersDo() {
    let policy = UrlPolicy.links
    for url in ["https://example.com", "/relative#frag", "MAILTO:a@b.c", "no-colon"] {
      XCTAssertTrue(policy.admits(url), url)
    }
    for url in ["javascript:alert(1)", " JaVa\tscript:alert(1)", "\u{1}file:///etc/passwd", "ms-settings:", "myapp://x"] {
      XCTAssertFalse(policy.admits(url), url)
    }
  }

  func testAnImageOutsideThePolicyIsNotAnImage() {
    let image = NodeJSON(type: "image", attrs: ["src": .string("file:///etc/passwd"), "alt": .string("Local")])
    XCTAssertNotEqual(renderer.classifier.classify(image), .image(src: "file:///etc/passwd", alt: "Local"))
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
      StepJSON(stepType: "replace", from: 33, to: 33, slice: SliceJSON(content: [NodeJSON(type: "text", text: "very ")]))
    )
    // Deleting the note link's placeholder deletes the atom.
    var deleted = old
    deleted.removeSubrange(try XCTUnwrap(deleted.range(of: "Roles")))
    let step = try XCTUnwrap(EditBridge.step(old: old, new: deleted))
    XCTAssertEqual(step.to.map { $0 - (step.from ?? 0) }, 1)
    XCTAssertNil(step.slice)
  }

  func testEditStepsApplyThroughTheSwiftCore() throws {
    let old = renderer.inline.render(paragraph.node, contentStart: paragraph.position + 1)
    var new = old
    new.insert(AttributedString("very "), at: try XCTUnwrap(new.range(of: "strong")).lowerBound)
    let step = try schema.stepFromJSON(try XCTUnwrap(EditBridge.step(old: old, new: new)))
    let before = try schema.nodeFromJSON(doc)
    let after = try XCTUnwrap(step.apply(before).doc)
    XCTAssertTrue(after.textContent.contains("Plain, very strong"))
    XCTAssertEqual(try step.invert(before).apply(after).doc?.toJSON(), doc)
  }

  func testPositionsCountUTF16LikeJavaScript() {
    let block = NodeJSON(type: "paragraph", content: [NodeJSON(type: "text", text: "👍 ok")])
    XCTAssertEqual(block.nodeSize(in: schema), 2 + 5)
    let text = renderer.inline.render(block, contentStart: 1)
    XCTAssertEqual(EditBridge.position(in: text, characterOffset: 1, preferEnd: true), 3)
  }
}
