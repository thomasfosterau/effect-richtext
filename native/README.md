# Native packages

Renderers and editors for documents of this package in Swift, Kotlin and C#, kept in step with the TypeScript core by shared golden files.

`trunk` holds the contract: this file and `fixtures/`, the golden JSON generated from the core (never edit it by hand). Each package is on its own branch, with its CI:

| Branch | Directory | What it holds |
| --- | --- | --- |
| [`feature/swift`](https://github.com/thomasfosterau/effect-richtext/tree/feature/swift/native/swift) | `swift/` | SwiftUI and TextKit package; its `Package.swift` is at the repository root (`swift test` there) |
| [`feature/kotlin`](https://github.com/thomasfosterau/effect-richtext/tree/feature/kotlin/native/kotlin) | `kotlin/` | Kotlin Multiplatform core and Compose package (`./gradlew test`) |
| [`feature/windows`](https://github.com/thomasfosterau/effect-richtext/tree/feature/windows/native/windows) | `windows/` | C# core and WinUI package (`dotnet test --project tests/EffectRichText.Tests`) |

A branch's package replays the fixtures of the `trunk` commit it is based on, so a format change on `trunk` reaches it only when the branch is rebased: run its tests then.

## Keeping in step

`vp run native:fixtures` regenerates `fixtures/` from the core: the manifests and documents from [tests/native/fixtures.test.ts](../tests/native/fixtures.test.ts), and the step cases by recording every step that the ported transform suites apply, plus seeded random steps ([tests/native/random.steps.ts](../tests/native/random.steps.ts)). Commit the result with the change that caused it.

The [Native workflow](../.github/workflows/native.yml) runs each check only when its paths change: it fails when `fixtures/` differs from what the core generates (`vp run native:fixtures:check`), and on a package's branch it also runs that package's tests whenever its sources or `native/fixtures/**` change. Its `native` job always reports, so it is the one check to require. The unit suite also replays every recorded step against the core, so a change in the core's behaviour fails there first.

Each package reads `../fixtures` from its own directory, and its tests must:

1. Decode both manifests in `fixtures/schemas`.
2. Read every `fixtures/docs/<name>.render.json`, and get `<name>.json` back exactly by dropping every `roles` key.
3. Accept every document in `fixtures/docs` against the kitchen-sink manifest (content machines, allowed marks, attributes), and reject every one in `fixtures/docs/invalid`.
4. Once the package has a document model of its own: replay every case in `fixtures/steps` with the test-builder manifest, matching the result document (or the failure, but not its message), the step map and every mapped position.

## Formats

### Schema manifest

`fixtures/schemas/<schema>.manifest.json`, written by `manifest(schema)` from `@thomasfosterau/effect-richtext/Native`. Its JSON Schema is `fixtures/format/manifest.schema.json`, for generating native types.

```jsonc
{
  "format": "effect-richtext/schema-manifest",
  "version": 1,
  "topNode": "doc",
  "nodes": [
    // In schema order: the first node of a group is the one ProseMirror creates by default.
    {
      "name": "heading",
      "kind": "textblock", // "text" | "inline" | "textblock" | "block"
      "inline": false,
      "groups": ["block"],
      "atom": false,
      "leaf": false,
      "code": false,
      "whitespace": "normal",
      "isolating": false,
      "defining": true,
      "linebreakReplacement": false,
      "content": 1, // index into contentMachines
      "contentExpression": "inline*", // for reading only
      "marks": null, // the marks allowed in its content; null: all, []: none
      "attrs": { "level": { "default": 1, "required": false, "jsonSchema": { "type": "integer" } } },
      "roles": [{ "id": "heading", "direct": true, "projection": "identity", "settable": true }]
    }
  ],
  "marks": [
    // In rank order.
    {
      "name": "link",
      "rank": 0,
      "groups": [],
      "inclusive": false,
      "spanning": true,
      "code": false,
      "excludes": ["link"],
      "attrs": {},
      "roles": []
    }
  ],
  "contentMachines": [
    // A content expression as a deterministic automaton. State 0 starts; content
    // is valid when it ends in a state with validEnd. `next` is in the order
    // ProseMirror tries edges when it fills required content.
    {
      "states": [
        {
          "validEnd": true,
          "next": [
            ["text", 0],
            ["image", 0]
          ]
        }
      ]
    }
  ],
  "roles": [
    // Every role a type plays, directly or through a role that extends it.
    // `view` is the JSON Schema of the view in render JSON.
    {
      "id": "link",
      "kind": "inline",
      "extends": [],
      "view": {
        "type": "object",
        "properties": { "href": { "type": "string" }, "title": { "anyOf": [{ "type": "string" }, { "type": "null" }] } }
      }
    }
  ]
}
```

A role binding's `projection` is `identity` when the attributes are the view, so native code can read the attributes as the view; when it is `custom`, only the TypeScript binding knows the projection, so read the view from render JSON. `settable` says whether the binding can write a view back as attributes.

### Render JSON

`fixtures/docs/<name>.render.json`, written by `renderJSON(node)`. It is the stored JSON of `node.toJSON()` with `roles` on every node and mark whose type plays roles: each role's id, mapped to its view. `Option` fields of a view are their value or `null`. A type that plays a role through another one carries both, so a renderer that knows only `link` can render an app's note link:

```json
{
  "type": "note_link",
  "attrs": { "noteId": "abc", "label": "Roles" },
  "roles": {
    "website/note-link": { "noteId": "abc", "label": "Roles" },
    "link": { "href": "/notes/abc", "title": "Roles" }
  }
}
```

Render JSON is derived for display: never store it. A renderer resolves a node by its name first, then by its roles, most specific first, and otherwise by its structure (`kind`, `code`, `whitespace`).

### Documents

`fixtures/docs/<name>.json` is the stored JSON, with every attribute. `fixtures/docs/invalid/<name>.json` holds `{ "reason", "doc" }`: a document of the kitchen-sink schema that breaks the rule in `reason`.

### Step cases

`fixtures/steps/<suite>.json`: one case a line, all on the test-builder schema.

```jsonc
{
  "doc": { "type": "doc", "content": [] }, // the document before
  "step": { "stepType": "replace", "from": 2, "to": 2, "slice": {} }, // Step JSON
  "map": [2, 0, 2], // the step map, as [start, oldSize, newSize] triples
  "result": { "doc": {} }, // or { "failed": "message" }
  "positions": [
    // when the step applies: every position, both ways
    { "pos": 2, "assoc": -1, "to": 2 },
    { "pos": 2, "assoc": 1, "to": 4, "deleted": true } // deleted, deletedBefore, deletedAfter, deletedAcross: present only when true
  ]
}
```

The recorded cases cover the step types `replace`, `replaceAround`, `addMark`, `removeMark`, `addNodeMark`, `removeNodeMark` and `attr`; the core also has `docAttr` and `markSet`.
