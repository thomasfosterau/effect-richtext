import Foundation

/// A run's marks, so that styling can key on marks that play no known role and edits keep them.
public enum DocMarksAttribute: CodableAttributedStringKey {
  public typealias Value = [MarkJSON]
  public static let name = "effectRichText.marks"
}

/// The document position of a run's first UTF-16 code unit: the bridge from an `AttributedString` back into
/// the document, for selections and, later, edits.
public enum DocPositionAttribute: CodableAttributedStringKey {
  public typealias Value = Int
  public static let name = "effectRichText.position"
}

/// The type name of the inline atom a run stands for.
public enum DocAtomAttribute: CodableAttributedStringKey {
  public typealias Value = String
  public static let name = "effectRichText.atom"
}

/// The core roles a run's marks play (`strong`, `emphasis`, `code`, `link`), as role ids.
public enum DocRolesAttribute: CodableAttributedStringKey {
  public typealias Value = [String]
  public static let name = "effectRichText.roles"
}
