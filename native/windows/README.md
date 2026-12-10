# Effect Rich Text for Windows

C# packages that render Effect Rich Text documents natively on Windows, read-only for now.

| Project | Target | What it does |
| --- | --- | --- |
| `src/EffectRichText` | `net10.0`, any OS | Reads a schema manifest and document JSON, checks a document against its schema, and lays it out as a platform-neutral render tree. |
| `src/EffectRichText.WinUI` | WinUI 3 (Windows App SDK) | Draws a render tree into one selectable `RichTextBlock`; `RichDocumentView` wraps it as a control. |
| `samples/Viewer` | WinUI 3, unpackaged | Shows the fixture document, or `Viewer manifest.json doc.render.json`. |

## The contract

The TypeScript package describes a document schema as a **schema manifest** (`effect-richtext/schema-manifest`, version 1): node and mark types, their structure, attributes, content expressions compiled to automata, mark rules and the roles each type plays. A document is rendered from its **render JSON**: its stored JSON with, on each node and mark that plays roles, a `roles` object mapping each role id to its view (an `Option` is its value or `null`). Role projections are TypeScript functions, so the TypeScript side computes the views; never store render JSON.

The SwiftUI and Kotlin packages read the same files. Until the shared exporter and fixtures land in the TypeScript package, the fixtures here are copied from the SwiftUI prototype.

## Use

```csharp
var view = new RichDocumentView
{
    Manifest = SchemaManifest.Parse(manifestJson),
    Document = DocNode.Parse(renderJson),
    Renderer = new RichTextBlockRenderer { LinkClicked = href => Navigate(href) },
};
```

Each node and mark is laid out by the first rule that applies: a rule for its type name, then a rule for one of the roles it plays, then its structure in the manifest. So a type the app has never heard of still renders by what it is (the website's note link plays `link`, so it renders as a link) or where it sits (an unknown textblock as a paragraph, an unknown block as its children). Add rules for the app's own types or roles on `DocumentLayout`:

```csharp
var layout = new DocumentLayout(manifest);
layout.BlocksByName["flowchart"] = (node, placement, context) => context.Emit(new CustomBlock(placement, node));
view.Layout = layout;
view.Renderer = new RichTextBlockRenderer { CustomBlock = node => new FlowchartView(node) };
```

`DocumentValidator.Validate(manifest, doc)` reports where a document breaks its schema: unknown types, content its expression does not allow, marks out of order or not allowed, and missing required attributes.

### What RichTextBlock can't do

RichTextBlock holds only paragraphs, so lists and quotes are indented paragraphs with a hanging marker, and tables, rules and custom blocks are embedded elements, which selection skips. Highlights are `TextHighlighter` ranges. `SchemaList`'s types play no roles yet, so `bullet_list` and `ordered_list` are laid out by name until they do.

## Develop

The library and its tests build anywhere with the .NET 10 SDK:

```sh
dotnet test --project tests/EffectRichText.Tests
```

The WinUI projects need Windows for a full build (the Windows SDK's `makepri` and `mt` are Windows programs). On other systems, `dotnet build src/EffectRichText.WinUI -p:AppxGeneratePriEnabled=false` still compiles the C#, and so does `dotnet build samples/Viewer -r win-x64 -p:AppxGeneratePriEnabled=false -p:WindowsAppSDKSelfContained=false`. The [Windows workflow](../../.github/workflows/windows.yml) builds everything on `windows-latest`.

`tests/EffectRichText.Tests/Fixtures/doc.render.txt` is the expected layout of the fixture document; when the fixtures change, update it from the failing test's output.
