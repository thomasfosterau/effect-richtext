// A schema shaped like the website's: the basic nodes and marks, plus a
// note link (an inline atom that is "really" a link) and a mention.
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import { DocSchema, Role } from "@thomasfosterau/effect-richtext/Model"
import { marks, nodes } from "@thomasfosterau/effect-richtext/SchemaBasic"

export const noteLink = Role.make("website/note-link", {
  kind: "inline",
  view: S.Struct({ noteId: S.String, label: S.String })
}).pipe(Role.extend(Role.link, (view) => ({ href: `/notes/${view.noteId}`, title: Option.some(view.label) })))

export const schema = DocSchema.makeUnsafe({
  nodes: {
    ...nodes,
    note_link: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { noteId: S.String, label: S.String },
      roles: [
        Role.play(noteLink, { set: (view) => ({ noteId: view.noteId, label: view.label }), get: (attrs) => attrs })
      ]
    },
    mention: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { userId: S.String, name: S.String },
      roles: [
        Role.play(Role.mention, {
          set: ({ id, label }) => ({ userId: id, name: label }),
          get: ({ name, userId }) => ({ kind: "user", id: userId, label: name })
        })
      ]
    }
  },
  marks
})
