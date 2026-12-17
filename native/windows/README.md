# Effect Rich Text for Windows

C# packages that render Effect Rich Text documents natively on Windows, read-only for now.

| Project | Target | What it does |
| --- | --- | --- |
| `src/EffectRichText` | `net10.0`, any OS | Reads a schema manifest and document JSON, checks a document against its schema, and lays it out as a platform-neutral render tree. |
| `src/EffectRichText.WinUI` | WinUI 3 (Windows App SDK) | Draws a render tree into one selectable `RichTextBlock`; `RichDocumentView` wraps it as a control. |
| `samples/Viewer` | WinUI 3, unpackaged | Shows the fixture documents, or `Viewer manifest.json doc.render.json`; `Viewer --snapshot out.png` saves them as a PNG, which the Windows workflow prints to its log. |

## The contract

The packages read the files [native/README.md](../README.md) describes: a **schema manifest** (`effect-richtext/schema-manifest`, version 1) per document schema, and a document's **render JSON**, its stored JSON with each node's and mark's role views under `roles`. The tests read the shared golden files in [native/fixtures](../fixtures) and run the checks that README lists; the step cases wait for a document model of the package's own (editing).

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

RichTextBlock holds only paragraphs, so lists and quotes are indented paragraphs with a hanging marker, and tables, rules and custom blocks are embedded elements, which selection skips. Highlights are `TextHighlighter` ranges.

## Develop

The library and its tests build anywhere with the .NET 10 SDK:

```sh
dotnet test --project tests/EffectRichText.Tests
```

The WinUI projects need Windows for a full build (the Windows SDK's `makepri` and `mt` are Windows programs). On other systems, `dotnet build src/EffectRichText.WinUI -p:AppxGeneratePriEnabled=false` still compiles the C#; the viewer's XAML compiler runs only on Windows. The [Native workflow](../../.github/workflows/native.yml) builds everything on Windows Server 2025. `global.json` pins the SDK band and `Directory.Build.props` the analysis level and C# version, so a new SDK cannot fail the build without a commit.

`tests/EffectRichText.Tests/Layouts/<name>.txt` is the expected layout of `fixtures/docs/<name>.render.json`; when the fixtures change, update it from the failing test's output.
