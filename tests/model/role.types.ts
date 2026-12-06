// Compile-time assertions for roles and typed groups. Never executed:
// `vp run check` type-checks this file, and every `@ts-expect-error`
// directive asserts that the statement below it must NOT compile.
import * as Option from "effect/Option"
import {
  type DocSchema,
  type MarkGroupNames,
  type Node,
  type NodeGroupNames,
  type NodesInGroup,
  Role
} from "@thomasfosterau/effect-richtext/Model"
import {
  defineBasicExtension,
  defineNodeRoles,
  type ExtensionMarks,
  type ExtensionNodes,
  union
} from "@thomasfosterau/effect-richtext/Extensions"
import type { Equals, Expect } from "../utils/types.ts"
import { type noteLink, schema } from "./role-fixture.ts"

type Sc = typeof schema

// A role's ids include those of the roles it extends.
export type NoteLinkIds = Expect<Equals<Role.IdsOf<typeof noteLink>, "website/note-link" | "link">>
export type LinkView = Expect<
  Equals<Role.ViewOf<typeof Role.link>, { readonly href: string; readonly title: Option.Option<string> }>
>

// Types playing a role, directly or through a role extending it.
export type LinkNodes = Expect<Equals<Role.NodesPlaying<Sc, typeof Role.link>, "note_link">>
export type LinkMarks = Expect<Equals<Role.MarksPlaying<Sc, typeof Role.link>, "link">>
export type MentionNodes = Expect<Equals<Role.NodesPlaying<Sc, typeof Role.mention>, "mention">>
export type NoStrongNodes = Expect<Equals<Role.NodesPlaying<Sc, typeof Role.strong>, never>>
export type RolesOfSchema = Expect<
  Equals<
    Role.RolesOf<Sc>,
    | "paragraph"
    | "blockquote"
    | "horizontal_rule"
    | "heading"
    | "code_block"
    | "image"
    | "hard_break"
    | "website/note-link"
    | "link"
    | "mention"
    | "emphasis"
    | "strong"
    | "code"
  >
>

// `plays` narrows a node to the types that play the role.
declare const inline: Node<Sc, NodesInGroup<Sc, "inline">>
if (Role.plays(inline, Role.link)) {
  type Narrowed = Expect<Equals<typeof inline, Node<Sc, "note_link">>>
}

// `typesOf` is typed by the types that play the role.
const linkTypes = Role.typesOf(schema, Role.link)
export type LinkTypeNames = Expect<Equals<(typeof linkTypes.nodes)[number]["name"], "note_link">>

// Typed groups.
export type BlockGroup = Expect<Equals<NodeGroupNames<Sc>, "block" | "inline">>
export type NoMarkGroups = Expect<Equals<MarkGroupNames<Sc>, never>>
export type BlockTypes = Expect<
  Equals<
    (typeof schema.groups.block)[number]["name"],
    "paragraph" | "blockquote" | "horizontal_rule" | "heading" | "code_block"
  >
>

declare const child: Node<Sc>
if (child.isInGroup("inline")) {
  type Narrowed = Expect<Equals<typeof child, Node<Sc, "text" | "image" | "hard_break" | "note_link" | "mention">>>
}
// @ts-expect-error a misspelled group doesn't compile
void child.isInGroup("blokc")

// A role added to a node another extension defines: an image is a link to its source.
const retrofitted = union(
  defineBasicExtension(),
  defineNodeRoles(
    "image",
    Role.play(Role.link, { get: ({ src }: { readonly src: string }) => ({ href: src, title: Option.none() }) })
  )
)
type Retrofitted = DocSchema<ExtensionNodes<typeof retrofitted>, ExtensionMarks<typeof retrofitted>>
export type RetrofittedLinkNodes = Expect<Equals<Role.NodesPlaying<Retrofitted, typeof Role.link>, "image">>
export type RetrofittedImageNodes = Expect<Equals<Role.NodesPlaying<Retrofitted, typeof Role.image>, "image">>
