// Compile-time assertions for `/Pandoc`: handlers are typed by the schema and
// the node they handle. `vp run check` type-checks this file; it is never executed.

import { type Document, Header, Span } from "@thomasfosterau/effect-document/schema"
import type * as Schema from "effect/Schema"
import { gfmSchema } from "@thomasfosterau/effect-richtext/Markdown"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import * as Pandoc from "@thomasfosterau/effect-richtext/Pandoc"

export const codec: Schema.Codec<Node<typeof gfmSchema>, Document> = Pandoc.codec(gfmSchema)

export const handled = Pandoc.codec(gfmSchema, {
  fromPandoc: {
    Header: (node, state) => {
      const level: number = node.level
      return state.node(state.schema.nodes.heading, { level }, state.inlines(node.content))
    }
  },
  toPandoc: {
    nodes: {
      heading: (node, state) => {
        const level: number = node.attrs.level
        return new Header({ level, content: state.inlines(node) })
      }
    },
    marks: { link: (_, content) => new Span({ content }) }
  }
})

export const unknownNode = Pandoc.codec(gfmSchema, {
  toPandoc: {
    nodes: {
      // @ts-expect-error the schema has no such node
      nothing: () => []
    }
  }
})

export const misspelt = Pandoc.codec(gfmSchema, {
  fromPandoc: {
    // @ts-expect-error not a node of an effect-document
    Heading: () => []
  }
})
