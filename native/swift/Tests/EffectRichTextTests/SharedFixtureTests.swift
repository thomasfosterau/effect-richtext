import EffectRichText
import Foundation
import XCTest

/// The checks native/README.md asks of every native package, against the golden files in native/fixtures.
final class SharedFixtureTests: XCTestCase {
  /// native/fixtures, found from this file: SwiftPM resources must sit inside a target.
  static let fixtures = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent() // EffectRichTextTests
    .deletingLastPathComponent() // Tests
    .deletingLastPathComponent() // swift
    .deletingLastPathComponent() // native
    .appendingPathComponent("fixtures")

  func load<T: Decodable>(_ type: T.Type, _ path: String) throws -> T {
    try JSONDecoder().decode(type, from: Data(contentsOf: Self.fixtures.appendingPathComponent(path)))
  }

  func files(_ directory: String) throws -> [String] {
    try FileManager.default.contentsOfDirectory(atPath: Self.fixtures.appendingPathComponent(directory).path)
      .filter { $0.hasSuffix(".json") }
      .sorted()
  }

  func schema(_ name: String) throws -> DocumentSchema {
    try DocumentSchema(manifest: load(SchemaManifest.self, "schemas/\(name).manifest.json"))
  }

  func testBothManifestsDecode() throws {
    XCTAssertFalse(try schema("kitchen-sink").nodes.isEmpty)
    XCTAssertFalse(try schema("test-builder").nodes.isEmpty)
  }

  func testRenderJSONIsTheStoredJSONWithRoles() throws {
    let names = try files("docs").filter { $0.hasSuffix(".render.json") }
    XCTAssertFalse(names.isEmpty)
    for name in names {
      let render = try load(NodeJSON.self, "docs/\(name)")
      let stored = try load(NodeJSON.self, "docs/\(name.replacingOccurrences(of: ".render.json", with: ".json"))")
      XCTAssertEqual(render.withoutRoles, stored, name)
    }
  }

  func testTheKitchenSinkSchemaAcceptsValidDocumentsAndRejectsInvalidOnes() throws {
    let schema = try schema("kitchen-sink")
    func accepts(_ doc: NodeJSON) -> Bool {
      guard schema.validate(doc).isEmpty, let node = try? schema.nodeFromJSON(doc) else { return false }
      return (try? node.check()) != nil
    }
    for name in try files("docs") where !name.hasSuffix(".render.json") {
      XCTAssertTrue(accepts(try load(NodeJSON.self, "docs/\(name)")), name)
    }
    struct Invalid: Decodable {
      var reason: String
      var doc: NodeJSON
    }
    let invalid = try files("docs/invalid")
    XCTAssertFalse(invalid.isEmpty)
    for name in invalid {
      let item = try load(Invalid.self, "docs/invalid/\(name)")
      XCTAssertFalse(accepts(item.doc), "\(name): \(item.reason)")
    }
  }

  struct StepCase: Decodable {
    struct Outcome: Decodable {
      var doc: NodeJSON?
      var failed: String?
    }

    struct Position: Decodable {
      var pos: Int
      var assoc: Int
      var to: Int
      var deleted: Bool?
      var deletedBefore: Bool?
      var deletedAfter: Bool?
      var deletedAcross: Bool?
    }

    var doc: NodeJSON
    var step: StepJSON
    var map: [Int]
    var result: Outcome
    var positions: [Position]?
  }

  func testEveryRecordedStepReplays() throws {
    let schema = try schema("test-builder")
    let suites = try files("steps")
    XCTAssertFalse(suites.isEmpty)
    var total = 0
    var failures = 0
    for suite in suites {
      let cases = try load([StepCase].self, "steps/\(suite)")
      for (index, item) in cases.enumerated() where failures < 20 {
        total += 1
        let name = "\(suite)#\(index)"
        func check(_ condition: Bool, _ message: @autoclosure () -> String) {
          if !condition {
            failures += 1
            XCTFail("\(name): \(message())")
          }
        }
        let doc = try schema.nodeFromJSON(item.doc)
        let step = try schema.stepFromJSON(item.step)
        let result = step.apply(doc)
        if let expected = item.result.doc {
          check(result.doc?.toJSON() == expected, "result differs (failed: \(result.failed ?? "no"))")
        } else {
          check(result.doc == nil, "should fail with \(item.result.failed ?? "")")
        }
        let map = step.getMap()
        check(map.ranges == item.map, "map \(map.ranges) != \(item.map)")
        for position in item.positions ?? [] {
          let mapped = map.mapResult(position.pos, assoc: position.assoc)
          check(
            mapped.pos == position.to
              && mapped.deleted == (position.deleted ?? false)
              && mapped.deletedBefore == (position.deletedBefore ?? false)
              && mapped.deletedAfter == (position.deletedAfter ?? false)
              && mapped.deletedAcross == (position.deletedAcross ?? false),
            "position \(position.pos) (\(position.assoc)) maps to \(mapped)"
          )
        }
      }
    }
    XCTAssertGreaterThan(total, 500)
  }
}

extension NodeJSON {
  /// The node with every `roles` key dropped: the stored JSON of render JSON.
  var withoutRoles: NodeJSON {
    var copy = self
    copy.roles = nil
    copy.content = content?.map(\.withoutRoles)
    copy.marks = marks?.map { MarkJSON(type: $0.type, attrs: $0.attrs) }
    return copy
  }
}
