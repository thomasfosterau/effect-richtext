#if canImport(SwiftUI) && (canImport(UIKit) || canImport(AppKit))
import EffectRichText
import SwiftUI
#if canImport(UIKit)
import UIKit
#else
import AppKit
#endif

/// An editor for an effect-richtext document: one TextKit 2 text view over the model's `TextProjection`.
///
/// The model stays the source of truth. Each edit the text view proposes becomes steps on the model, and the
/// view is redrawn from the result, so what shows is always a valid document. Input method composition
/// (marked text) runs natively and is turned into steps when it is committed. Undo and redo go through the
/// model's history.
public struct RichTextEditor {
  @Binding var model: EditorModel
  let styler: EditorStyler

  public init(model: Binding<EditorModel>, renderer: DocumentRenderer, baseSize: CGFloat = 17) {
    _model = model
    styler = EditorStyler(renderer: renderer, baseSize: baseSize)
  }

  public init(model: Binding<EditorModel>, styler: EditorStyler) {
    _model = model
    self.styler = styler
  }

  @MainActor public func makeCoordinator() -> Coordinator { Coordinator(self) }

  @MainActor
  public final class Coordinator: NSObject {
    var parent: RichTextEditor
    private var renderedDoc: Node?
    private var renderedSelection: EditorModel.Selection?
    private var isRendering = false

    init(_ parent: RichTextEditor) {
      self.parent = parent
    }

    /// Apply a text change to the model and redraw. Returns whether the model changed.
    @discardableResult
    func edit(_ range: Range<Int>, _ replacement: String, in view: TextViewType) -> Bool {
      var model = parent.model
      let changed = model.replaceText(range, with: replacement)
      parent.model = model
      if changed { registerUndo(in: view) }
      render(view, force: true)
      return changed
    }

    /// Bring the model in line with text the view changed by itself, such as committed composition.
    func syncText(of view: TextViewType) {
      guard !isRendering, !view.hasMarkedTextCompat else { return }
      if let change = TextDiff.change(from: parent.model.projection.text, to: view.plainText) {
        edit(change.range, change.replacement, in: view)
      }
    }

    func syncSelection(of view: TextViewType) {
      guard !isRendering, !view.hasMarkedTextCompat else { return }
      let range = view.selectedOffsets
      var model = parent.model
      model.selectText(range)
      if model.selection != parent.model.selection { parent.model = model }
      renderedSelection = model.selection
    }

    func render(_ view: TextViewType, force: Bool = false) {
      let model = parent.model
      let docChanged = force || renderedDoc !== model.doc
      guard docChanged || renderedSelection != model.selection else { return }
      isRendering = true
      defer { isRendering = false }
      if docChanged {
        view.setAttributedText(parent.styler.attributedString(model.projection))
        renderedDoc = model.doc
      }
      view.selectedOffsets = model.textSelection
      renderedSelection = model.selection
    }

    private func registerUndo(in view: TextViewType) {
      guard let undoManager = view.undoManager else { return }
      undoManager.registerUndo(withTarget: self) { coordinator in
        coordinator.history(in: view, undo: true)
      }
    }

    private func history(in view: TextViewType, undo: Bool) {
      var model = parent.model
      guard undo ? model.undo() : model.redo() else { return }
      parent.model = model
      render(view, force: true)
      view.undoManager?.registerUndo(withTarget: self) { coordinator in
        coordinator.history(in: view, undo: !undo)
      }
    }
  }
}

#if canImport(UIKit)
public typealias TextViewType = UITextView

extension UITextView {
  var hasMarkedTextCompat: Bool { markedTextRange != nil }
  var plainText: String { text ?? "" }
  func setAttributedText(_ text: NSAttributedString) { textStorage.setAttributedString(text) }
  var selectedOffsets: Range<Int> {
    get { selectedRange.location ..< selectedRange.location + selectedRange.length }
    set { selectedRange = NSRange(location: newValue.lowerBound, length: newValue.count) }
  }
}

extension RichTextEditor: UIViewRepresentable {
  public func makeUIView(context: Context) -> UITextView {
    let view = UITextView(usingTextLayoutManager: true)
    view.delegate = context.coordinator
    view.allowsEditingTextAttributes = false
    view.autocorrectionType = .default
    view.backgroundColor = .clear
    context.coordinator.render(view, force: true)
    return view
  }

  public func updateUIView(_ view: UITextView, context: Context) {
    context.coordinator.parent = self
    context.coordinator.render(view)
  }
}

extension RichTextEditor.Coordinator: UITextViewDelegate {
  public func textView(_ view: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
    if view.markedTextRange != nil { return true }
    edit(range.location ..< range.location + range.length, text, in: view)
    return false
  }

  public func textViewDidChange(_ view: UITextView) { syncText(of: view) }
  public func textViewDidChangeSelection(_ view: UITextView) { syncSelection(of: view) }
}
#else
public typealias TextViewType = NSTextView

extension NSTextView {
  var hasMarkedTextCompat: Bool { hasMarkedText() }
  var plainText: String { string }
  func setAttributedText(_ text: NSAttributedString) { textStorage?.setAttributedString(text) }
  var selectedOffsets: Range<Int> {
    get { selectedRange().location ..< selectedRange().location + selectedRange().length }
    set { setSelectedRange(NSRange(location: newValue.lowerBound, length: newValue.count)) }
  }
}

extension RichTextEditor: NSViewRepresentable {
  public func makeNSView(context: Context) -> NSScrollView {
    let view = NSTextView(usingTextLayoutManager: true)
    view.delegate = context.coordinator
    view.isRichText = true
    view.allowsUndo = true
    view.drawsBackground = false
    view.isVerticallyResizable = true
    view.autoresizingMask = [.width]
    view.textContainer?.widthTracksTextView = true
    let scroll = NSScrollView()
    scroll.hasVerticalScroller = true
    scroll.drawsBackground = false
    scroll.documentView = view
    context.coordinator.render(view, force: true)
    return scroll
  }

  public func updateNSView(_ scroll: NSScrollView, context: Context) {
    context.coordinator.parent = self
    if let view = scroll.documentView as? NSTextView { context.coordinator.render(view) }
  }
}

extension RichTextEditor.Coordinator: NSTextViewDelegate {
  public func textView(
    _ view: NSTextView, shouldChangeTextIn range: NSRange, replacementString text: String?
  ) -> Bool {
    if view.hasMarkedText() { return true }
    edit(range.location ..< range.location + range.length, text ?? "", in: view)
    return false
  }

  public func textDidChange(_ notification: Notification) {
    if let view = notification.object as? NSTextView { syncText(of: view) }
  }

  public func textViewDidChangeSelection(_ notification: Notification) {
    if let view = notification.object as? NSTextView { syncSelection(of: view) }
  }
}
#endif
#endif
