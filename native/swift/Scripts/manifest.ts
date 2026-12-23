// Prototype: describe a DocSchema as a JSON "schema manifest" that a
// native renderer (Swift, Kotlin, C#) can load at runtime. Not part of
// the package; see ../README.md.
import * as Arr from "effect/Array"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import { identity } from "effect/Function"
import type { AnySchema, ContentMatch, Mark, MarkType, Node, NodeJSON, NodeType } from "../../../src/Model.ts"
import { Role } from "../../../src/Model.ts"

type Json = null | boolean | number | string | ReadonlyArray<Json> | { readonly [k: string]: Json }

export interface AttrManifest {
  readonly default?: Json
  readonly required: boolean
  readonly jsonSchema: Json
}

export interface RoleBindingManifest {
  readonly id: string
  /** The spec names this role, rather than a role extending it. */
  readonly direct: boolean
  /** `identity`: the attributes are the view. `custom`: only JS knows the projection. */
  readonly projection: "identity" | "custom"
  readonly settable: boolean
}

export interface NodeManifest {
  readonly name: string
  readonly kind: "text" | "inline" | "textblock" | "block"
  readonly groups: ReadonlyArray<string>
  readonly atom: boolean
  readonly leaf: boolean
  readonly code: boolean
  readonly whitespace: "pre" | "normal"
  readonly isolating: boolean
  readonly defining: boolean
  readonly linebreakReplacement: boolean
  /** Index into `contentMachines`. */
  readonly content: number
  /** Mark names allowed in this node's content; null means all. */
  readonly marks: ReadonlyArray<string> | null
  readonly attrs: Readonly<Record<string, AttrManifest>>
  readonly roles: ReadonlyArray<RoleBindingManifest>
}

export interface MarkManifest {
  readonly name: string
  readonly rank: number
  readonly groups: ReadonlyArray<string>
  readonly inclusive: boolean
  readonly spanning: boolean
  readonly code: boolean
  readonly excludes: ReadonlyArray<string>
  readonly attrs: Readonly<Record<string, AttrManifest>>
  readonly roles: ReadonlyArray<RoleBindingManifest>
}

/** A content expression compiled to a DFA: state 0 is the start. */
export interface ContentMachine {
  readonly states: ReadonlyArray<{
    readonly validEnd: boolean
    readonly next: ReadonlyArray<readonly [string, number]>
  }>
}

export interface RoleManifest {
  readonly id: string
  readonly kind: string
  readonly extends: ReadonlyArray<string>
  readonly view: Json
}

export interface SchemaManifest {
  readonly format: "effect-richtext/schema-manifest"
  readonly version: 1
  readonly topNode: string
  readonly nodes: ReadonlyArray<NodeManifest>
  readonly marks: ReadonlyArray<MarkManifest>
  readonly contentMachines: ReadonlyArray<ContentMachine>
  readonly roles: ReadonlyArray<RoleManifest>
}

const jsonSchemaOf = (schema: S.Top): Json => {
  const doc = S.toJsonSchemaDocument(schema)
  return Object.keys(doc.definitions).length
    ? ({ ...(doc.schema as object), $defs: doc.definitions } as Json)
    : (doc.schema as Json)
}

const attrsOf = (type: NodeType | MarkType): Record<string, AttrManifest> =>
  Object.fromEntries(
    Object.entries(type.attrs).map(([name, attr]) => [
      name,
      {
        ...(attr.hasDefault ? { default: attr.default as Json } : {}),
        required: attr.isRequired,
        jsonSchema: Option.match(attr.schema, { onNone: () => ({}), onSome: jsonSchemaOf })
      }
    ])
  )

const rolesOf = (type: NodeType | MarkType): Array<RoleBindingManifest> =>
  Object.entries(type.roles).map(([id, played]) => ({
    id,
    direct: played.direct,
    projection: played.get === identity ? "identity" : "custom",
    settable: Option.isSome(played.set)
  }))

class Machines {
  readonly machines: Array<ContentMachine> = []
  readonly seen = new Map<ContentMatch, number>()

  add(start: ContentMatch): number {
    const existing = this.seen.get(start)
    if (existing !== undefined) return existing
    const index: Array<ContentMatch> = []
    const visit = (match: ContentMatch): number => {
      const at = index.indexOf(match)
      if (at > -1) return at
      index.push(match)
      match.next.forEach(({ next }) => visit(next))
      return index.length - 1
    }
    visit(start)
    const machine: ContentMachine = {
      states: index.map((match) => ({
        validEnd: match.validEnd,
        next: match.next.map(({ type, next }) => [type.name, index.indexOf(next)] as const)
      }))
    }
    // Equal expressions compile to distinct but identical machines; share them.
    const key = JSON.stringify(machine)
    const same = this.machines.findIndex((m) => JSON.stringify(m) === key)
    const at = same > -1 ? same : this.machines.push(machine) - 1
    this.seen.set(start, at)
    return at
  }
}

const nodeKind = (type: NodeType): NodeManifest["kind"] =>
  type.isText ? "text" : type.isInline ? "inline" : type.isTextblock ? "textblock" : "block"

/** Describe a document schema as a JSON manifest, optionally with the definitions of the roles it uses. */
export const toManifest = (schema: AnySchema): SchemaManifest => {
  const machines = new Machines()
  const roles = new Map<string, Role.Any>()
  const collect = (type: NodeType | MarkType) =>
    Object.values(type.roles).forEach(({ role }) => roles.set(role.id, role))
  const nodes = Object.values(schema.nodes).flatMap((type): Array<NodeManifest> => {
    if (!type) return []
    collect(type)
    return [
      {
        name: type.name,
        kind: nodeKind(type),
        groups: type.groups,
        atom: type.isAtom,
        leaf: type.isLeaf,
        code: !!type.spec.code,
        whitespace: type.whitespace,
        isolating: !!type.spec.isolating,
        defining: !!(type.spec.defining ?? type.spec.definingForContent),
        linebreakReplacement: !!type.spec.linebreakReplacement,
        content: machines.add(type.contentMatch),
        marks: Option.match(type.markSet, { onNone: () => null, onSome: (set) => set.map((m) => m.name) }),
        attrs: attrsOf(type),
        roles: rolesOf(type)
      }
    ]
  })
  const marks = Object.values(schema.marks).flatMap((type): Array<MarkManifest> => {
    if (!type) return []
    collect(type)
    return [
      {
        name: type.name,
        rank: type.rank,
        groups: type.groups,
        inclusive: type.spec.inclusive ?? true,
        spanning: type.spec.spanning ?? true,
        code: !!type.spec.code,
        excludes: type.excluded.map((m) => m.name),
        attrs: attrsOf(type),
        roles: rolesOf(type)
      }
    ]
  })
  return {
    format: "effect-richtext/schema-manifest",
    version: 1,
    topNode: schema.topNodeType.name,
    nodes,
    marks,
    contentMachines: machines.machines,
    roles: [...roles.values()].map((role) => ({
      id: role.id,
      kind: role.kind,
      extends: role.parents.map((p) => p.role.id),
      // Views hold `Option`s; describe their JSON encoding.
      view: jsonSchemaOf(S.toCodecJson(role.view))
    }))
  }
}

// A role view as JSON: `Option` fields become their value or null, the
// shape the Android and Windows prototypes also read.
const viewJSON = (view: Role.AnyView): Json =>
  Object.fromEntries(
    Object.entries(view).map(([key, value]) => [
      key,
      (Option.isOption(value) ? Option.getOrNull(value) : value) as Json
    ])
  )

const rolesJSON = (carrier: Node | Mark): Record<string, Json> | undefined => {
  const entries = Object.values(carrier.type.roles).flatMap(({ role }) =>
    Arr.fromOption(Option.map(Role.get(carrier, role), (view) => [role.id, viewJSON(view)] as const))
  )
  return entries.length ? Object.fromEntries(entries) : undefined
}

/**
 * A document's JSON for rendering: `toJSON` plus, on each node and mark
 * that plays roles, `roles` mapping each role id to its view. A derived
 * copy: never store it, and strip `roles` before reading it back.
 */
export const toRenderJSON = (node: Node): NodeJSON & { readonly roles?: Record<string, Json> } => {
  const json = node.toJSON()
  const roles = rolesJSON(node)
  const content: Array<ReturnType<typeof toRenderJSON>> = []
  node.forEach((child) => content.push(toRenderJSON(child)))
  return {
    ...json,
    ...(roles ? { roles } : {}),
    ...(content.length ? { content } : {}),
    ...(json.marks
      ? {
          marks: node.marks.map((mark) => {
            const markRoles = rolesJSON(mark)
            return { ...mark.toJSON(), ...(markRoles ? { roles: markRoles } : {}) }
          })
        }
      : {})
  }
}
