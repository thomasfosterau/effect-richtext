#if canImport(UIKit) || canImport(AppKit)
import EffectRichText
import Foundation
#if canImport(UIKit)
import UIKit
typealias PlatformFont = UIFont
typealias PlatformColor = UIColor
#else
import AppKit
typealias PlatformFont = NSFont
typealias PlatformColor = NSColor
#endif

/// Styles a `TextProjection` for a TextKit text view: block kinds by role (headings, code, quotes, lists) and
/// marks by role (strong, emphasis, code, link). Extra mark styles go in `markAttributes`.
public struct EditorStyler {
  public var renderer: DocumentRenderer
  public var baseSize: CGFloat
  /// Extra attributes for a mark type, by name, merged over the role styling.
  public var markAttributes: [String: [NSAttributedString.Key: Any]] = [
    "highlight": [.backgroundColor: PlatformColor.systemYellow.withAlphaComponent(0.35)]
  ]

  public init(renderer: DocumentRenderer, baseSize: CGFloat = 17) {
    self.renderer = renderer
    self.baseSize = baseSize
  }

  public func attributedString(_ projection: TextProjection) -> NSAttributedString {
    let result = NSMutableAttributedString()
    for (index, line) in projection.lines.enumerated() {
      let style = blockStyle(line)
      if index > 0 { result.append(NSAttributedString(string: "\n", attributes: style.attributes)) }
      if line.isTextblock {
        for child in line.node.children {
          let text = child.text ?? (EditorStyler.isHardBreak(child, renderer) ? TextProjection.hardBreakCharacter : TextProjection.atomCharacter)
          result.append(NSAttributedString(string: text, attributes: inlineAttributes(child, block: style)))
        }
      } else {
        var attributes = style.attributes
        attributes[.foregroundColor] = PlatformColor.separatorColorCompat
        result.append(NSAttributedString(string: TextProjection.atomCharacter, attributes: attributes))
      }
    }
    return result
  }

  struct BlockStyle {
    var font: PlatformFont
    var attributes: [NSAttributedString.Key: Any]
  }

  func blockStyle(_ line: TextProjection.Line) -> BlockStyle {
    var font = PlatformFont.systemFont(ofSize: baseSize)
    let paragraph = NSMutableParagraphStyle()
    paragraph.paragraphSpacing = baseSize * 0.5
    var color = PlatformColor.labelColorCompat
    var indent: CGFloat = 0
    var lists: [NSTextList] = []
    for ancestor in line.ancestors {
      switch renderer.classifier.classify(ancestor.toJSON()) {
      case .blockquote, .container:
        indent += baseSize
        color = PlatformColor.secondaryLabelColorCompat
      case .bulletList:
        lists.append(NSTextList(markerFormat: .disc, options: 0))
        indent += baseSize * 1.5
      case let .orderedList(start):
        let list = NSTextList(markerFormat: .decimal, options: 0)
        list.startingItemNumber = start
        lists.append(list)
        indent += baseSize * 1.5
      default:
        break
      }
    }
    switch renderer.classifier.classify(line.node.toJSON()) {
    case let .heading(level):
      let sizes: [CGFloat] = [1.75, 1.45, 1.25, 1.1]
      font = PlatformFont.boldSystemFont(ofSize: baseSize * sizes[Swift.min(Swift.max(level, 1), sizes.count) - 1])
    case .codeBlock:
      font = PlatformFont.monospacedSystemFont(ofSize: baseSize * 0.9, weight: .regular)
    default:
      break
    }
    paragraph.firstLineHeadIndent = indent
    paragraph.headIndent = indent
    paragraph.textLists = lists
    return BlockStyle(font: font, attributes: [.font: font, .paragraphStyle: paragraph, .foregroundColor: color])
  }

  func inlineAttributes(_ node: Node, block: BlockStyle) -> [NSAttributedString.Key: Any] {
    var attributes = block.attributes
    var bold = false
    var italic = false
    var code = false
    for mark in node.marks {
      let name = mark.type.name
      if renderer.roles.plays(name, .strong) { bold = true }
      if renderer.roles.plays(name, .emphasis) { italic = true }
      if renderer.roles.plays(name, .code) { code = true }
      if let link = renderer.roles.view(.link, of: mark.toJSON()), let href = link["href"]?.stringValue,
         let url = URL(string: href) {
        attributes[.link] = url
      }
      if let extra = markAttributes[name] { attributes.merge(extra) { $1 } }
    }
    var font = code ? PlatformFont.monospacedSystemFont(ofSize: block.font.pointSize * 0.92, weight: .regular) : block.font
    font = font.with(bold: bold, italic: italic)
    attributes[.font] = font
    if !node.isText { attributes[.foregroundColor] = PlatformColor.systemBlue }
    return attributes
  }

  static func isHardBreak(_ node: Node, _ renderer: DocumentRenderer) -> Bool {
    node.type.name == "hard_break" || renderer.roles.plays(node.type.name, .hardBreak)
  }
}

extension PlatformFont {
  func with(bold: Bool, italic: Bool) -> PlatformFont {
    guard bold || italic else { return self }
    #if canImport(UIKit)
    var traits = fontDescriptor.symbolicTraits
    if bold { traits.insert(.traitBold) }
    if italic { traits.insert(.traitItalic) }
    guard let descriptor = fontDescriptor.withSymbolicTraits(traits) else { return self }
    return UIFont(descriptor: descriptor, size: pointSize)
    #else
    var traits = fontDescriptor.symbolicTraits
    if bold { traits.insert(.bold) }
    if italic { traits.insert(.italic) }
    return NSFont(descriptor: fontDescriptor.withSymbolicTraits(traits), size: pointSize) ?? self
    #endif
  }
}

extension PlatformColor {
  #if canImport(UIKit)
  static var labelColorCompat: UIColor { .label }
  static var secondaryLabelColorCompat: UIColor { .secondaryLabel }
  static var separatorColorCompat: UIColor { .separator }
  #else
  static var labelColorCompat: NSColor { .labelColor }
  static var secondaryLabelColorCompat: NSColor { .secondaryLabelColor }
  static var separatorColorCompat: NSColor { .separatorColor }
  #endif
}
#endif
