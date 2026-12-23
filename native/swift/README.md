# EffectRichText for Swift

A Swift package that reads, renders and edits effect-richtext documents natively. The package manifest is [`Package.swift`](../../Package.swift) at the repository root, so Swift Package Manager can add this repository by URL. The package is on the `feature/swift` branch, not in releases after 0.10.0:

```swift
.package(url: "https://github.com/thomasfosterau/effect-richtext", branch: "feature/swift")
```

| Product | What it holds |
| --- | --- |
| `EffectRichText` | Foundation only, builds on Linux: the schema manifest, document JSON, a port of the document model (`Node`, `Fragment`, `Mark`, `ResolvedPos`, `Slice` and replace) and of the steps (`ReplaceStep`, `ReplaceAroundStep`, mark, node-mark, attribute and doc-attribute steps, `StepMap`, `Mapping`), plus roles and `AttributedString` rendering. |
| `EffectRichTextUI` | SwiftUI views: `RichTextView` renders a document read-only; `RichTextEditor` edits one in a TextKit 2 text view (UIKit or AppKit). |

## Editing

`EditorModel` (in `EffectRichText`, so it is tested on Linux) holds the document, the selection, the marks for the next typed text and the undo history. It flattens the document to one string (`TextProjection`): textblocks are lines, and an inline atom or a leaf block is one U+FFFC. A text view's edit of that string becomes steps. Typing, deleting, joining and splitting blocks (list items split as items, and Enter at the end of a heading starts a paragraph), hard breaks (U+2028) and marks all work this way. `onSteps` reports each change's steps as JSON-ready values, for syncing with TypeScript or a server, and `apply(remote:)` takes steps made elsewhere.

`RichTextEditor` wraps a TextKit 2 `UITextView` or `NSTextView`. The view proposes each edit, the model applies it, and the view is redrawn from the model. Input method composition runs natively and is applied when committed.

Not yet supported: edits the replace algorithm alone can't make, such as joining blocks at different depths (Backspace from a list item into the paragraph before it). These need ProseMirror's replace fitter, which isn't ported yet, so the editor refuses them and leaves the document unchanged. There are also no input rules, no keyboard shortcuts for marks (call `toggleMark`), and no table editing.

## The contract with TypeScript

- **Schema**: `toManifest(schema)` writes a JSON manifest. Content expressions are compiled automata, so Swift checks content exactly as TypeScript does.
- **Documents and steps**: the JSON `Node.toJSON` and `Step.toJSON` write, unchanged. A step made in Swift applies in TypeScript and the reverse.
- **Positions** count UTF-16 code units, as JavaScript strings do.
- **Roles**: the render copy (`toRenderJSON`) carries role views under `roles`. Without it, Swift projects role views from the manifest. Custom projections are registered natively.

The ported model is checked against TypeScript itself, twice. `SharedFixtureTests` runs the checks that [native/README.md](../README.md) asks of every native package, against the golden files in `native/fixtures`: both manifests decode, render JSON is the stored JSON plus `roles`, valid and invalid documents are told apart, and every step recorded from the ported transform suites replays. In addition, `Scripts/emit.ts` records about 600 random steps of its own: transforms, raw replaces that mostly fail, and mark and attribute steps. For each it records the document, the result or the failure, the step map, every position mapping and the inverse. `StepReplayTests` replays them all.

Attribute values aren't checked against their JSON Schemas yet; only required attributes and defaults are.

## Working on it

```sh
node --experimental-transform-types --no-warnings native/swift/Scripts/emit.ts  # regenerate fixtures
swift test                                                                       # from the repository root
```

CI ([native.yml](../../.github/workflows/native.yml)) runs the tests on macOS (a pinned Xcode) and Linux (the official `swift` image), both on the Swift in `.swift-version`, builds the views for iOS, and prints a PNG snapshot of the sample document to its log as base64.
