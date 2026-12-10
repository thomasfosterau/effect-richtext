import EffectRichText
import EffectRichTextFixtures
import Foundation
import XCTest

/// Replays steps recorded from the TypeScript transform: each must give the same document (or fail where
/// TypeScript fails), the same step map and position mappings, and the same inverse.
final class StepReplayTests: XCTestCase {
  struct Outcome: Decodable {
    var doc: NodeJSON?
    var failed: String?
  }

  struct Case: Decodable {
    var name: String
    var doc: NodeJSON
    var step: StepJSON
    var result: Outcome
    var map: [Int]
    var mappings: [[Int]]
    var inverted: StepJSON?
  }

  struct Cases: Decodable { var cases: [Case] }

  func testTransformSteps() throws { try replay("transform") }
  func testRawReplaceSteps() throws { try replay("raw") }
  func testMarkAndAttrSteps() throws { try replay("marks") }

  func cases(_ name: String) throws -> [Case] {
    guard let url = Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources/steps") else {
      throw CocoaError(.fileNoSuchFile)
    }
    return try JSONDecoder().decode(Cases.self, from: Data(contentsOf: url)).cases
  }

  func replay(_ fixture: String) throws {
    let schema = try DocumentSchema(json: Fixtures.data("manifest"))
    let cases = try cases(fixture)
    XCTAssertFalse(cases.isEmpty)
    var failures = 0
    for item in cases where failures < 10 {
      func check(_ condition: Bool, _ message: @autoclosure () -> String) {
        if !condition {
          failures += 1
          XCTFail("\(item.name): \(message())")
        }
      }
      let doc = try schema.nodeFromJSON(item.doc)
      check(doc.toJSON() == item.doc, "document doesn't round-trip")
      let step = try schema.stepFromJSON(item.step)
      check(step.toJSON() == item.step, "step doesn't round-trip: \(step.toJSON())")
      let result = step.apply(doc)
      if let expected = item.result.doc {
        check(result.doc?.toJSON() == expected, "result differs (failed: \(result.failed ?? "no"))")
        if let resultDoc = result.doc { XCTAssertNoThrow(try resultDoc.check(), item.name) }
      } else {
        check(result.doc == nil, "should fail with \(item.result.failed ?? "")")
      }
      let map = step.getMap()
      check(map.ranges == item.map, "map \(map.ranges) != \(item.map)")
      let mappings = (0 ... doc.content.size).map { pos -> [Int] in
        let back = map.mapResult(pos, assoc: -1)
        let forward = map.mapResult(pos, assoc: 1)
        return [back.pos, back.delInfo, forward.pos, forward.delInfo]
      }
      check(mappings == item.mappings, "mappings differ")
      if let inverted = item.inverted {
        let inverse = try step.invert(doc)
        check(inverse.toJSON() == inverted, "inverse \(inverse.toJSON()) != \(inverted)")
        if let after = result.doc {
          check(inverse.apply(after).doc?.toJSON() == item.doc, "inverse doesn't restore the document")
        }
      }
    }
  }
}
