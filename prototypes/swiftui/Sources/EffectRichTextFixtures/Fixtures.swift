import Foundation

/// The schema manifest and sample document that `manifest/emit.ts` writes.
public enum Fixtures {
  public static func data(_ name: String) throws -> Data {
    guard let url = Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Resources") else {
      throw CocoaError(.fileNoSuchFile)
    }
    return try Data(contentsOf: url)
  }
}
