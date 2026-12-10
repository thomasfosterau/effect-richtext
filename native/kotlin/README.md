# effect-richtext for Kotlin

Renders [effect-richtext](../../README.md) documents natively with Compose Multiplatform, on Android and desktop (including Windows). It's read-only for now; editing is planned.

> [!CAUTION]
> Experimental. Not yet published to Maven; the API may change.

## Modules

| Module | What it holds |
| --- | --- |
| `core` | The data a renderer reads, free of UI types: the schema manifest, documents and their role views, content machines, inline text layout. Kotlin Multiplatform (JVM and Android). |
| `compose` | `RichText`, a Compose renderer built on `core`. Compose Multiplatform (Android and desktop). |

## What it reads

effect-richtext's TypeScript describes a document schema to native code in two JSON files:

- **The schema manifest** (format `effect-richtext/schema-manifest`, version 1): each node and mark type's kind, flags, attributes with their defaults, content expression as a state machine, and the roles it plays.
- **Render JSON**: a document's JSON with each node and mark carrying `roles`, its role views, computed in TypeScript. A role's view can be projected from attributes by TypeScript code (a note link plays `link` with `href = /notes/<id>`), so only render JSON lets the renderer show such nodes by role. Stored JSON also renders, with views only for identity projections.

`fixtures/` holds a manifest, a stored document and its render JSON that the tests replay.

## Usage

```kotlin
val schema = DocumentSchema(parseManifest(manifestJson))
val document = parseDocument(renderJson)

RichText(document, schema, style = RichTextStyle(body = MaterialTheme.typography.bodyLarge))
```

`RichText` draws each node with the renderer for its type name, else the first role it plays that has one, else by its kind. So an app's own node types (a callout that plays `blockquote`) render without Kotlin code. Add or replace renderers by type name or role:

```kotlin
val renderers = RichTextRenderers.Default.with(
    blocks = mapOf("callout" to { node -> Callout(node) }),
    marks = mapOf("highlight" to { SpanStyle(background = Color.Yellow) }),
    atom = { atom -> AsyncImage(model = schema.view(atom.node, CoreRoles.IMAGE)?.string("src"), contentDescription = null) },
)
```

For long documents, `LazyColumn { richTextItems(document, schema) }` composes only the blocks on screen.

## Development

```sh
./gradlew build                 # build and test every target
./gradlew :core:jvmTest         # the core's tests only
./gradlew :compose:snapshot     # render the fixture document to compose/build/snapshot/document.png
```

The build downloads Compose and the Android Gradle plugin from Google's Maven repository. CI ([native-kotlin.yml](../../.github/workflows/native-kotlin.yml)) runs the build and prints the snapshot, base64-encoded, to its log.
