import Foundation

/// The URL schemes a renderer opens or loads, read as effect-richtext's `isSafeUrl` reads them:
/// tab, LF and CR are dropped anywhere and leading C0 controls and spaces before the scheme is
/// read, so `" JaVa\tscript:"` is a `javascript:` URL. Relative URLs and fragments are always
/// admitted.
public struct UrlPolicy: Equatable, Sendable {
  /// The admitted schemes, lowercase and without the colon.
  public var allowedSchemes: Set<String>

  public init(allowedSchemes: some Sequence<String>) {
    self.allowedSchemes = Set(allowedSchemes.map { $0.lowercased() })
  }

  /// What links open by default: `http`, `https`, `mailto` and `tel`.
  public static let links = UrlPolicy(allowedSchemes: ["http", "https", "mailto", "tel"])

  /// What images load by default: `http`, `https` and `data`.
  public static let images = UrlPolicy(allowedSchemes: ["http", "https", "data"])

  /// This policy with `schemes` admitted too, e.g. `UrlPolicy.links.with("sms")`.
  public func with(_ schemes: String...) -> UrlPolicy {
    UrlPolicy(allowedSchemes: allowedSchemes.union(schemes))
  }

  /// Whether `url` is relative or has one of the allowed schemes.
  public func admits(_ url: String) -> Bool {
    let scalars = url.unicodeScalars
      .filter { $0 != "\t" && $0 != "\n" && $0 != "\r" }
      .drop { $0.value <= 0x20 }
    guard let first = scalars.first, first.isASCII, first.properties.isAlphabetic else { return true }
    var scheme = String.UnicodeScalarView()
    for scalar in scalars {
      if scalar == ":" { return allowedSchemes.contains(String(scheme).lowercased()) }
      let allowed = scalar.isASCII && (scalar.properties.isAlphabetic || ("0"..."9" as ClosedRange<Unicode.Scalar>).contains(scalar) || "+.-".unicodeScalars.contains(scalar))
      if !allowed { return true }
      scheme.append(scalar)
    }
    return true
  }
}
