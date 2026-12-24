// Compile-time assertions for `/Mdast`: its trees are `@types/mdast`'s, and
// handlers are typed by the schema and the node they handle. `vp run check`
// type-checks this file; it is never executed.
import type * as MdastTypes from "mdast"
import type * as Schema from "effect/Schema"
import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
import * as Mdast from "@thomasfosterau/effect-richtext/Mdast"
import type { Node } from "@thomasfosterau/effect-richtext/Model"

declare const theirs: MdastTypes.Root
declare const ours: Mdast.Root

export const read: Mdast.Root = theirs
export const written: MdastTypes.Root = ours

export const codec: Schema.Codec<Node<typeof gfmSchema>, Mdast.Root> = Mdast.codec(gfmSchema)

export const handled = Mdast.codec(gfmSchema, {
  fromMdast: {
    nodes: {
      heading: (node, state) => {
        const depth: 1 | 2 | 3 | 4 | 5 | 6 = node.depth
        return state.node(state.schema.nodes.heading, { level: depth }, state.children(node))
      }
    },
    custom: { containerDirective: (node: { readonly children: ReadonlyArray<object> }, state) => state.children(node) }
  },
  toMdast: {
    nodes: {
      heading: (node, state) => {
        const level: number = node.attrs.level
        return { type: "heading", depth: level > 1 ? 2 : 1, children: state.children(node) }
      }
    },
    marks: { link: (mark, children) => ({ type: "link", url: mark.attrs.href, children }) }
  }
})

export const unknownNode = Mdast.codec(gfmSchema, {
  toMdast: {
    nodes: {
      // @ts-expect-error the schema has no such node
      nothing: () => ({ type: "thematicBreak" })
    }
  }
})

export const misspelt = Mdast.codec(gfmSchema, {
  fromMdast: {
    nodes: {
      // @ts-expect-error not a node of CommonMark or GFM, so `custom` holds it
      headign: () => []
    }
  }
})
