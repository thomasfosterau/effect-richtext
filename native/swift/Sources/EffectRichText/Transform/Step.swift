import Foundation

/// The result of applying a step: the new document, or why the step failed.
public struct StepResult: Sendable {
  public let doc: Node?
  public let failed: String?

  public static func ok(_ doc: Node) -> StepResult { StepResult(doc: doc, failed: nil) }
  public static func fail(_ message: String) -> StepResult { StepResult(doc: nil, failed: message) }

  /// Run `body`, turning a `ModelError` it throws into a failed result.
  static func catching(_ body: () throws -> StepResult) -> StepResult {
    do { return try body() } catch let error as ModelError { return .fail(error.message) } catch {
      return .fail(String(describing: error))
    }
  }

  static func fromReplace(_ doc: Node, _ from: Int, _ to: Int, _ slice: Slice) -> StepResult {
    catching { .ok(try doc.replace(from, to, slice)) }
  }
}

/// An atomic change to a document, as in effect-richtext's `/Transform`. Steps serialise to the same JSON,
/// so steps made natively and in TypeScript are interchangeable.
public protocol Step: Sendable {
  func apply(_ doc: Node) -> StepResult
  /// The position changes the step makes.
  func getMap() -> StepMap
  /// The step that undoes this one, given the document before it.
  func invert(_ doc: Node) throws -> any Step
  /// The step mapped through position changes, or nil when its range was deleted.
  func map(_ mapping: Mappable) -> (any Step)?
  func toJSON() -> StepJSON
}

extension Step {
  public func getMap() -> StepMap { .empty }
}

/// A step in effect-richtext's JSON format. Fields a step type doesn't use are nil.
public struct StepJSON: Codable, Hashable, Sendable {
  public var stepType: String
  public var from: Int?
  public var to: Int?
  public var gapFrom: Int?
  public var gapTo: Int?
  public var insert: Int?
  public var slice: SliceJSON?
  public var structure: Bool?
  public var mark: MarkJSON?
  public var pos: Int?
  public var attr: String?
  public var value: JSONValue?
  /// The steps of a `markSet` step.
  public var steps: [StepJSON]?

  public init(
    stepType: String, from: Int? = nil, to: Int? = nil, gapFrom: Int? = nil, gapTo: Int? = nil, insert: Int? = nil,
    slice: SliceJSON? = nil, structure: Bool? = nil, mark: MarkJSON? = nil, pos: Int? = nil, attr: String? = nil,
    value: JSONValue? = nil
  ) {
    self.stepType = stepType
    self.from = from
    self.to = to
    self.gapFrom = gapFrom
    self.gapTo = gapTo
    self.insert = insert
    self.slice = slice
    self.structure = structure
    self.mark = mark
    self.pos = pos
    self.attr = attr
    self.value = value
  }
}

extension DocumentSchema {
  /// Read a step from its JSON. Throws a `ModelError` for unknown step types and malformed fields.
  public func stepFromJSON(_ json: StepJSON) throws -> any Step {
    func need(_ value: Int?) throws -> Int {
      guard let value else { throw ModelError(.json, "Invalid input for \(json.stepType) step") }
      return value
    }
    func markValue() throws -> Mark {
      guard let mark = json.mark else { throw ModelError(.json, "Invalid input for \(json.stepType) step") }
      return try markFromJSON(mark)
    }
    switch json.stepType {
    case "replace":
      return ReplaceStep(
        from: try need(json.from), to: try need(json.to), slice: try sliceFromJSON(json.slice),
        structure: json.structure ?? false
      )
    case "replaceAround":
      return ReplaceAroundStep(
        from: try need(json.from), to: try need(json.to), gapFrom: try need(json.gapFrom), gapTo: try need(json.gapTo),
        slice: try sliceFromJSON(json.slice), insert: try need(json.insert), structure: json.structure ?? false
      )
    case "addMark": return AddMarkStep(from: try need(json.from), to: try need(json.to), mark: try markValue())
    case "removeMark": return RemoveMarkStep(from: try need(json.from), to: try need(json.to), mark: try markValue())
    case "addNodeMark": return AddNodeMarkStep(pos: try need(json.pos), mark: try markValue())
    case "removeNodeMark": return RemoveNodeMarkStep(pos: try need(json.pos), mark: try markValue())
    case "attr":
      guard let attr = json.attr else { throw ModelError(.json, "Invalid input for AttrStep.fromJSON") }
      return AttrStep(pos: try need(json.pos), attr: attr, value: json.value ?? .null)
    case "markSet":
      let steps = try (json.steps ?? []).map { step -> any Step in
        guard step.stepType == "addMark" || step.stepType == "removeMark" else {
          throw ModelError(.json, "Invalid JSON for MarkSetStep")
        }
        return try stepFromJSON(step)
      }
      return MarkSetStep(steps: steps)
    case "docAttr":
      guard let attr = json.attr else { throw ModelError(.json, "Invalid input for DocAttrStep.fromJSON") }
      return DocAttrStep(attr: attr, value: json.value ?? .null)
    default:
      throw ModelError(.json, "No step type \(json.stepType) defined")
    }
  }
}
