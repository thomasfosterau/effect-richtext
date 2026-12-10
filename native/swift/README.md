# EffectRichText for Swift

A Swift package that reads, renders and edits effect-richtext documents natively. The package manifest is [`Package.swift`](../../Package.swift) at the repository root, so Swift Package Manager can add this repository by URL.

| Product | What it holds |
| --- | --- |
| `EffectRichText` | Foundation only, builds on Linux: the schema manifest, document JSON, a port of the document model (`Node`, `Fragment`, `Mark`, `ResolvedPos`, `Slice` and replace) and of the steps (`ReplaceStep`, `ReplaceAroundStep`, mark, node-mark, attribute and doc-attribute steps, `StepMap`, `Mapping`), plus roles and `AttributedString` rendering. |
| `EffectRichTextUI` | SwiftUI views: `RichTextView` renders a document read-only. |

## The contract with TypeScript

- **Schema**: `toManifest(schema)` writes a JSON manifest. Content expressions are compiled automata, so Swift checks content exactly as TypeScript does.
- **Documents and steps**: the JSON `Node.toJSON` and `Step.toJSON` write, unchanged. A step made in Swift applies in TypeScript and the reverse.
- **Positions** count UTF-16 code units, as JavaScript strings do.
- **Roles**: the render copy (`toRenderJSON`) carries role views under `roles`. Without it, Swift projects role views from the manifest. Custom projections are registered natively.

The ported model is checked against TypeScript itself. `Scripts/emit.ts` records about 600 random steps: transforms, raw replaces that mostly fail, and mark and attribute steps. For each it records the document, the result or the failure, the step map, every position mapping and the inverse. `StepReplayTests` replays them all.

Attribute values aren't checked against their JSON Schemas yet; only required attributes and defaults are.

## Working on it

```sh
node --experimental-transform-types --no-warnings native/swift/Scripts/emit.ts  # regenerate fixtures
swift test                                                                       # from the repository root
```

CI ([swift.yml](../../.github/workflows/swift.yml)) runs the tests on macOS and Linux, builds the views for iOS, and prints a PNG snapshot of the sample document to its log as base64.
