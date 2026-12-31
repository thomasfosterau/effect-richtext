import { assert, describe, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Option from "effect/Option"
import {
  createEditorUnsafe,
  defineBasicExtension,
  defineDoc,
  defineParagraph,
  definePlugin,
  defineText,
  type Extension,
  type ExtensionTypes,
  requireRoles,
  union
} from "@thomasfosterau/effect-richtext/Extensions"
import { Role, SchemaDefinitionError } from "@thomasfosterau/effect-richtext/Model"
import { Plugin } from "@thomasfosterau/effect-richtext/State"
import { getSome } from "../utils/option.ts"

// A plugin written against roles: it lists the hrefs of every link,
// whatever the schema calls its link types.
const linkList = requireRoles(
  [Role.link],
  definePlugin(
    new Plugin({
      name: "links",
      state: {
        init: (_config, state) => Role.find(state.doc, Role.link).map(({ view }) => view.href),
        apply: (tr, value) => (tr.docChanged ? Role.find(tr.doc, Role.link).map(({ view }) => view.href) : value)
      }
    })
  )
)

describe("requireRoles", () => {
  it("runs on a schema whose types play the roles", () => {
    const editor = createEditorUnsafe(union(defineBasicExtension(), linkList), {
      doc: '<p><a href="/a">a</a> and <a href="/b">b</a></p>'
    })
    const plugin = getPlugin(editor.state.plugins, "links")
    assert.deepStrictEqual(plugin.getState(editor.state), Option.some(["/a", "/b"]))
  })

  it("fails to create an editor whose schema doesn't play a required role", () => {
    // Widened, so that the static check (see extensions.types.ts) doesn't apply.
    const extension: Extension<ExtensionTypes & { readonly R: never }> = union(
      defineDoc(),
      defineText(),
      defineParagraph(),
      linkList
    )
    assert.throws(() => createEditorUnsafe(extension), SchemaDefinitionError, "Missing role: link")
  })
})

const getPlugin = (plugins: ReadonlyArray<Plugin<any, any, any, any>>, name: string) =>
  getSome(Array.findFirst(plugins, (plugin) => plugin.spec.name === name))
