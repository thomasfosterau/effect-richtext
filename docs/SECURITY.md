# Security

## Reporting a vulnerability

Report privately via [**Report a vulnerability**](https://github.com/thomasfosterau/effect-richtext/security/advisories/new), not a public issue. Include a description, reproduction steps, and the affected version and entry point.

## Scope

The package parses and renders HTML: the DOM parser (`/model`), clipboard handling and the view (`/view`), and the Markdown and HTML helpers. As in ProseMirror, a schema's `parseDOM` / `toDOM` rules decide what markup survives, so parse untrusted content with a schema that admits only what you mean to render. Script execution, or markup a schema does not admit, through those paths is in scope.

## Untrusted content

- **URLs.** The stock schemas (`SchemaBasic`, `compat/schema-basic` and the Markdown schema) admit a link's `href` only when it is relative or `http:`, `https:` or `mailto:`, and an image's `src` only when it is relative or `http:`, `https:` or `data:`. A URL outside that policy is not parsed from HTML (a link keeps its text; an image is dropped) and not rendered by `toDOM`, so `Html.toHTML` and a read-only view never emit a `javascript:` link, even for a stored document that holds one. `Model.isSafeUrl` reads a scheme as browsers do (ignoring tabs, newlines and leading control characters). To admit more schemes, build the specs with `SchemaBasic.linkSpec({ allowedSchemes })` / `imageSpec({ allowedSchemes })`; never add `javascript`, `vbscript` or `data` to a link's. A schema of your own that renders URLs should check them with `isSafeUrl` in its `parseDOM` and `toDOM`. The Markdown serializer escapes destinations so that a URL cannot end or reopen one.
- **URL policy.** On top of the schemas' own checks, a `UrlPolicy` applies to every node and mark that plays `Role.link` or `Role.image`, whatever the schema: `DocFromJSON` (stored and agent-written documents), `Html.toHTML` / `serialize`, `Html.fromHTML` / `parse` / `parseSlice`, `MarkdownParser`, and the view's clipboard paste. The default, `UrlPolicy.safe`, admits relative URLs, `http:`, `https:`, `mailto:` and `tel:` in links, and relative URLs, `http:`, `https:` and `data:` in images; a link mark it refuses is dropped (its text kept) and a link or image node removed. `DocFromJSON(schema, { onDisallowed: "fail" })` fails the decode with the URL's path instead. Pass `urlPolicy` (`clipboardUrlPolicy` on the view) to narrow or widen it, `UrlPolicy.unrestricted` to switch it off, and `UrlPolicy.Url(policy)` as the schema of a URL attribute that plays no role. A schema widened with `linkSpec({ allowedSchemes })` needs a matching `urlPolicy` too.
- **Native renderers.** `Native.renderJSON` applies the URL policy to role views too: a link's `href` or an image's `src` outside it is `null` (pass `{ urlPolicy }` to change it). The Kotlin, Swift and .NET renderers also check every URL they open or load against their own `UrlPolicy` (`Links`, `Images`), so stored JSON that skips `renderJSON` is still safe: a link outside the policy renders as plain text and an image as its alt text.
- **The built-in HTML parser** (`Html.makeDocument`, used when there is no global `document`) runs in time proportional to its input: it keeps at most 1024 attributes per element and nests at most 512 deep (`makeDocument({ maxAttributes, maxDepth })`), the deeper elements becoming siblings as in browsers. `HtmlParser` hands HTML over the same limits to it. Cap the length of HTML you accept as well.
- **Tag and attribute names.** Don't take a `toDOM` spec's tag or attribute names from document data without validating them. `renderSpec` fails with a `DOMSpecError` for a name containing whitespace, `/`, `>`, `"`, `'`, `=` or `<`, and the built-in DOM throws an `InvalidCharacterError` for one as browsers do, but a name that is valid yet unintended (`onclick`, `script`) is rendered.
- **Tables.** A cell's `colspan` and `rowspan` are whole numbers from 1 to 1000 (`tableNodes({ maxCellSpan })`): a larger span in pasted HTML is read as 1, and a stored document holding one fails to load.

## Supply chain

- Publishing uses npm OIDC trusted publishing from a protected, manually approved `release` environment; only that job holds `id-token: write`.
- Privileged release jobs install with `--frozen-lockfile --ignore-scripts`, restore no cache, and publish with `--ignore-scripts`.
- Workflows default to `permissions: {}`, check out without persisted credentials, and pin actions to full commit SHAs.
- Runtime dependencies are `@thomasfosterau/effect-document` (which brings `@thomasfosterau/effect-ext` and `fflate`), its peer `@thomasfosterau/effect-parse`, `entities`, `rope-sequence` and `w3c-keyname`; `effect` is a peer. pnpm holds new versions for 24 hours, and CI runs `pnpm audit --audit-level high`.
