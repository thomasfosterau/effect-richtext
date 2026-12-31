import { assert as effectAssert, it } from "@effect/vitest"
import { assert, describe } from "vite-plus/test"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as HashMap from "effect/HashMap"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as Ref from "effect/Ref"
import { withBlockIds } from "@thomasfosterau/effect-richtext/BlockId"
import {
  checkTransclusion,
  defineEmbeds,
  EmbedNotFound,
  EmbedResolver,
  type EmbedSource,
  embedNodes,
  embedsToHTML,
  embedToMarkdown,
  embedViewPlugin,
  type Embeds,
  type LinkPreview,
  resolveEmbed,
  resolveEmbeds,
  resolveToHTML,
  type Resolution,
  TransclusionCycle,
  transclusionNodeSpec
} from "@thomasfosterau/effect-richtext/Embed"
import { createEditorUnsafe, defineBasicExtension, union } from "@thomasfosterau/effect-richtext/Extensions"
import { fromHTMLUnsafe, HtmlEnvironment, makeDocument, toHTML } from "@thomasfosterau/effect-richtext/Html"
import { defaultMarkdownSerializer, MarkdownSerializer, marks, nodes } from "@thomasfosterau/effect-richtext/Markdown"
import { DocSchema, type Node } from "@thomasfosterau/effect-richtext/Model"
import { EditorState } from "@thomasfosterau/effect-richtext/State"
import { EditorView } from "@thomasfosterau/effect-richtext/View"

const schema = DocSchema.makeUnsafe(
  withBlockIds({ nodes: { ...nodes, ...embedNodes }, marks }, { types: ["paragraph", "heading"] })
)

const para = (text: string, id?: string) =>
  schema.nodes.paragraph.createUnsafe({ id: id ?? null }, schema.textUnsafe(text))
const transclusion = (docId: string, blockId?: string) =>
  schema.nodes.transclusion.createUnsafe({ docId, blockId: blockId ?? null })
const card = (url: string) => schema.nodes.link_card.createUnsafe({ url })
const doc = (...children: ReadonlyArray<Node<any, any>>) => schema.nodes.doc.createUnsafe(undefined, children)

const library = HashMap.make(
  ["a", doc(para("Alpha"), transclusion("b"))],
  ["b", doc(para("Beta", "b1"), para("Bravo", "b2"), transclusion("a"))],
  ["c", doc(para("Charlie", "c1"))],
  ["d", doc(transclusion("c", "c1"), card("https://example.com/d"))],
  ["self", doc(para("Me"), transclusion("self"))]
)

const previews = HashMap.make<ReadonlyArray<readonly [string, LinkPreview]>>(
  [
    "https://example.com/",
    {
      title: Option.some("Example"),
      description: Option.some("An example site"),
      image: Option.some("https://example.com/i.png"),
      siteName: Option.some("example.com")
    }
  ],
  [
    "https://example.com/d",
    {
      title: Option.none(),
      description: Option.none(),
      image: Option.some("javascript:alert(1)"),
      siteName: Option.none()
    }
  ]
)

const source: EmbedSource = {
  transclusion: (ref) =>
    Option.match(HashMap.get(library, ref.docId), {
      onNone: () => Effect.fail(new EmbedNotFound({ reference: ref.docId })),
      onSome: (found) => Effect.succeed({ doc: found, title: Option.some(`Doc ${ref.docId}`) })
    }),
  linkCard: (url) => Effect.fromOption(HashMap.get(previews, url), () => new EmbedNotFound({ reference: url }))
}

const getLibrary = (id: string) => Option.getOrElse(HashMap.get(library, id), () => assert.fail(`no document ${id}`))

const withSource = (embeds: EmbedSource = source) => Effect.provideService(EmbedResolver, embeds)

const get = (embeds: Embeds, key: string): Resolution =>
  Option.getOrElse(HashMap.get(embeds, key), () => assert.fail(`no resolution for ${key}`))

const transcluded = (resolution: Resolution) =>
  Predicate.isTagged(resolution, "Transcluded")
    ? resolution
    : assert.fail(`expected Transcluded, got ${resolution._tag}`)

const failure = (resolution: Resolution) =>
  Predicate.isTagged(resolution, "Failed") ? resolution.error : assert.fail(`expected Failed, got ${resolution._tag}`)

const failedTag = (resolution: Resolution) => failure(resolution)._tag

describe("embed nodes", () => {
  it("round-trip through JSON and HTML unresolved", () => {
    const start = doc(transclusion("notes/a", "b1"), transclusion("notes/b"), card("https://example.com/"))
    assert.ok(schema.nodeFromJSONUnsafe(start.toJSON()).eq(start))
    const html = toHTML(start, { document: makeDocument() })
    assert.include(html, 'data-doc-id="notes/a"')
    assert.include(html, 'href="notes/a#b1"')
    assert.include(html, 'href="https://example.com/"')
    assert.ok(fromHTMLUnsafe(schema, html, { document: makeDocument() }).eq(start))
  })

  it("never links a refused URL", () => {
    const html = toHTML(doc(card("javascript:alert(1)"), transclusion("javascript:alert(1)")), {
      document: makeDocument()
    })
    assert.notInclude(html, "href")
    assert.include(html, "javascript:alert(1)")
  })

  it("uses the host's links in the fallback", () => {
    const custom = DocSchema.makeUnsafe({
      nodes: { ...nodes, transclusion: transclusionNodeSpec({ href: (ref) => `/notes/${ref.docId}` }) },
      marks
    })
    const html = toHTML(
      custom.nodes.doc.createUnsafe(undefined, [custom.nodes.transclusion.createUnsafe({ docId: "x" })]),
      {
        document: makeDocument()
      }
    )
    assert.include(html, 'href="/notes/x"')
  })

  it("serializes to Markdown as links", () => {
    const serializer = new MarkdownSerializer(
      { ...defaultMarkdownSerializer.nodes, ...embedToMarkdown() },
      defaultMarkdownSerializer.marks
    )
    assert.strictEqual(
      serializer.serializeUnsafe(doc(para("Before"), transclusion("notes/a", "b1"), card("https://example.com/x y"))),
      "Before\n\n[notes/a#b1](notes/a#b1)\n\n<https://example.com/x%20y>"
    )
    assert.strictEqual(serializer.serializeUnsafe(doc(card("javascript:alert(1)"))), "javascript:alert(1)")
  })
})

describe("resolving", () => {
  it.effect("transcludes a document, and refuses one that shows itself", () =>
    Effect.gen(function* () {
      const embeds = yield* resolveEmbeds(getLibrary("a"), { docId: "a" })
      const transcludedResult = transcluded(get(embeds, "transclusion:b"))
      effectAssert.deepStrictEqual(transcludedResult.title, Option.some("Doc b"))
      effectAssert.strictEqual(transcludedResult.content.childCount, 3)
      // b transcludes a, which is the document being shown.
      effectAssert.strictEqual(failedTag(get(transcludedResult.embeds, "transclusion:a")), "TransclusionCycle")
      const self = yield* resolveEmbeds(getLibrary("self"), { docId: "self" })
      effectAssert.strictEqual(failedTag(get(self, "transclusion:self")), "TransclusionCycle")
    }).pipe(withSource())
  )

  it.effect("stops a cycle that doesn't pass through the root", () =>
    Effect.gen(function* () {
      // Without a docId, a → b → a is refused at the second a.
      const embeds = yield* resolveEmbeds(doc(transclusion("a")))
      const firstTranscluded = transcluded(get(embeds, "transclusion:a"))
      const secondTranscluded = transcluded(get(firstTranscluded.embeds, "transclusion:b"))
      const error = failure(get(secondTranscluded.embeds, "transclusion:a"))
      effectAssert.deepStrictEqual(error, new TransclusionCycle({ docId: "a", path: ["a", "b", "a"] }))
    }).pipe(withSource())
  )

  it.effect("shows one block by its id, and fails for a missing one", () =>
    Effect.gen(function* () {
      const embeds = yield* resolveEmbeds(doc(transclusion("b", "b2"), transclusion("b", "nope")))
      const b2 = transcluded(get(embeds, "transclusion:b#b2"))
      effectAssert.strictEqual(b2.content.childCount, 1)
      effectAssert.strictEqual(b2.content.textBetween(0, b2.content.size), "Bravo")
      effectAssert.strictEqual(failedTag(get(embeds, "transclusion:b#nope")), "BlockNotFound")
    }).pipe(withSource())
  )

  it.effect("reports missing documents and previews, and refuses disallowed URLs unresolved", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0)
      const counting = withSource({
        ...source,
        linkCard: (url) =>
          Effect.andThen(
            Ref.update(calls, (count) => count + 1),
            source.linkCard(url)
          )
      })
      const embeds = yield* resolveEmbeds(
        doc(
          transclusion("missing"),
          card("https://example.com/gone"),
          card("javascript:alert(1)"),
          card("https://example.com/")
        )
      ).pipe(counting)
      effectAssert.strictEqual(failedTag(get(embeds, "transclusion:missing")), "EmbedNotFound")
      effectAssert.strictEqual(failedTag(get(embeds, "link:https://example.com/gone")), "EmbedNotFound")
      effectAssert.strictEqual(failedTag(get(embeds, "link:javascript:alert(1)")), "EmbedUrlRefused")
      effectAssert.strictEqual(get(embeds, "link:https://example.com/")._tag, "Previewed")
      effectAssert.strictEqual(yield* Ref.get(calls), 2)
    })
  )

  it.effect("limits how deep transclusions nest", () =>
    Effect.gen(function* () {
      const chain = withSource({
        ...source,
        transclusion: (ref) => Effect.succeed({ doc: doc(transclusion(`${ref.docId}x`)), title: Option.none() })
      })
      const resolution = yield* resolveEmbed(transclusion("x"), { maxDepth: 2 }).pipe(chain)
      const first = transcluded(resolution)
      const second = transcluded(get(first.embeds, "transclusion:xx"))
      const third = transcluded(get(second.embeds, "transclusion:xxx"))
      effectAssert.strictEqual(failedTag(get(third.embeds, "transclusion:xxxx")), "TransclusionTooDeep")
    })
  )

  it.effect("checks a transclusion before it is saved", () =>
    Effect.gen(function* () {
      // c transcludes nothing, so a may show it; b shows a, so a may not show b.
      effectAssert.ok(
        Exit.isSuccess(yield* Effect.exit(checkTransclusion("a", { docId: "c", blockId: Option.none() })))
      )
      const cycle = yield* Effect.flip(checkTransclusion("a", { docId: "b", blockId: Option.none() }))
      effectAssert.strictEqual(cycle._tag, "TransclusionCycle")
      // Only the transclusions inside the chosen block count.
      effectAssert.ok(
        Exit.isSuccess(yield* Effect.exit(checkTransclusion("a", { docId: "b", blockId: Option.some("b1") })))
      )
      const self = yield* Effect.flip(checkTransclusion("d", { docId: "d", blockId: Option.none() }))
      effectAssert.strictEqual(self._tag, "TransclusionCycle")
      const missing = yield* Effect.flip(checkTransclusion("a", { docId: "zzz", blockId: Option.none() }))
      effectAssert.strictEqual(missing._tag, "EmbedNotFound")
    }).pipe(withSource())
  )
})

describe("HTML with embeds", () => {
  it.effect("renders transcluded content, previews and fallbacks, and parses back", () =>
    Effect.gen(function* () {
      const page = doc(para("Top"), transclusion("d"), card("https://example.com/"), transclusion("missing"))
      const html = yield* resolveToHTML(page, { docId: "page" })
      effectAssert.include(html, '<div class="transclusion-content">')
      effectAssert.include(html, '<p id="c1">Charlie</p>')
      effectAssert.include(html, '<a class="transclusion-link" href="d">Doc d</a>')
      effectAssert.include(html, '<span class="link-card-title">Example</span>')
      effectAssert.include(html, 'src="https://example.com/i.png"')
      // d's card has a preview image the policy refuses.
      effectAssert.notInclude(html, "javascript:")
      effectAssert.include(html, 'data-embed-error="EmbedNotFound"')
      const parsed = fromHTMLUnsafe(schema, html, { document: makeDocument() })
      effectAssert.ok(parsed.eq(page))
    }).pipe(withSource(), Effect.provideService(HtmlEnvironment, { document: makeDocument() }))
  )

  it("falls back for embeds missing from the resolutions", () => {
    const html = embedsToHTML(doc(transclusion("a")), HashMap.empty(), makeDocument())
    assert.include(html, "transclusion-fallback")
    assert.notInclude(html, "data-embed-error")
  })
})

const mount = (node: Node<any, any>, embeds: EmbedSource, options: { readonly docId?: string } = {}) => {
  const state = EditorState.createUnsafe({
    schema,
    doc: doc(para("x"), node),
    plugins: [embedViewPlugin({ resolver: embeds, ...options })]
  })
  return EditorView.makeUnsafe(document.body.appendChild(document.createElement("div")), { state })
}

const embedDom = (view: EditorView<any, any, any>) =>
  view.dom.querySelector(".embed-node") ?? assert.fail("no embed node view")

describe("EmbedView", () => {
  it("shows what resolved at once when the resolver answers synchronously", () => {
    const view = mount(transclusion("c"), source)
    const dom = embedDom(view)
    assert.include(dom.innerHTML, "Charlie")
    assert.isNull(dom.getAttribute("aria-busy"))
    view.destroy()
  })

  it("shows the fallback for a cycle", () => {
    const view = mount(transclusion("self"), source, { docId: "self" })
    assert.strictEqual(embedDom(view).firstElementChild?.getAttribute("data-embed-error"), "TransclusionCycle")
    view.destroy()
  })

  it.live("shows a placeholder until the resolver answers", () =>
    Effect.gen(function* () {
      const gate = yield* Deferred.make<void>()
      const slow: EmbedSource = {
        ...source,
        linkCard: (url) => Effect.andThen(Deferred.await(gate), source.linkCard(url))
      }
      const view = mount(card("https://example.com/"), slow)
      const dom = embedDom(view)
      effectAssert.strictEqual(dom.getAttribute("aria-busy"), "true")
      effectAssert.include(dom.textContent ?? "", "Loading…")
      yield* Deferred.succeed(gate, undefined)
      yield* Effect.sleep("10 millis")
      effectAssert.include(dom.innerHTML, "link-card-title")
      effectAssert.isNull(dom.getAttribute("aria-busy"))
      view.destroy()
    })
  )

  it.live("resolves again when the reference changes, and interrupts on destroy", () =>
    Effect.gen(function* () {
      const interrupted = yield* Ref.make(0)
      const never: EmbedSource = {
        ...source,
        transclusion: (ref) =>
          ref.docId === "slow"
            ? Effect.onInterrupt(Effect.never, () => Ref.update(interrupted, (count) => count + 1))
            : source.transclusion(ref)
      }
      const view = mount(transclusion("slow"), never)
      yield* Effect.sleep("5 millis")
      const pos = view.state.doc.childUnsafe(0).nodeSize
      view.dispatchUnsafe(view.state.tr.setNodeMarkupUnsafe(pos, undefined, { docId: "c", blockId: null }))
      yield* Effect.sleep("5 millis")
      effectAssert.strictEqual(yield* Ref.get(interrupted), 1)
      effectAssert.include(embedDom(view).innerHTML, "Charlie")
      view.dispatchUnsafe(view.state.tr.setNodeMarkupUnsafe(pos, undefined, { docId: "slow", blockId: null }))
      yield* Effect.sleep("5 millis")
      view.destroy()
      yield* Effect.sleep("5 millis")
      effectAssert.strictEqual(yield* Ref.get(interrupted), 2)
    })
  )

  it("is what defineEmbeds puts in an editor", () => {
    const editor = createEditorUnsafe(union(defineBasicExtension(), defineEmbeds({ resolver: source })))
    const node = editor.schema.nodes.transclusion.createUnsafe({ docId: "c" })
    const view = EditorView.makeUnsafe(document.body.appendChild(document.createElement("div")), {
      state: editor.state.applyUnsafe(editor.state.tr.insertUnsafe(0, node))
    })
    assert.ok(view.dom.querySelector(".embed-node"))
    assert.include(view.dom.innerHTML, "Charlie")
    view.destroy()
  })
})
