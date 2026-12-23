import Foundation

/// The single replacement that turns one string into another: the common prefix and suffix are kept, and
/// boundaries never split a surrogate pair. Used when a text view changed its text itself (input method
/// composition), to turn the change into an edit of the document.
public enum TextDiff {
  public static func change(from old: String, to new: String) -> (range: Range<Int>, replacement: String)? {
    let before = Array(old.utf16)
    let after = Array(new.utf16)
    guard before != after else { return nil }
    var prefix = 0
    while prefix < before.count, prefix < after.count, before[prefix] == after[prefix] { prefix += 1 }
    if prefix > 0, UTF16.isLeadSurrogate(before[prefix - 1]) { prefix -= 1 }
    var suffix = 0
    while suffix < before.count - prefix, suffix < after.count - prefix,
          before[before.count - 1 - suffix] == after[after.count - 1 - suffix] { suffix += 1 }
    if suffix > 0, UTF16.isTrailSurrogate(before[before.count - suffix]) { suffix -= 1 }
    let replacement = String(decoding: after[prefix ..< after.count - suffix], as: UTF16.self)
    return (prefix ..< before.count - suffix, replacement)
  }
}
