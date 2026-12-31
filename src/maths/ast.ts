import * as Schema from "effect/Schema"

/**
 * A maths expression: presentation structure, close to MathML's. Every
 * case is a plain JSON object, so a document stores it as it is.
 *
 * @since 0.9.0
 * @category models
 */
export type MathNode =
  | Identifier
  | Num
  | Operator
  | Text
  | Space
  | Row
  | Frac
  | Sqrt
  | Root
  | Sub
  | Sup
  | SubSup
  | Accent
  | Fenced
  | Matrix
  | Styled
  | Unparsed

/**
 * A variable or function name (`x`, `α`, `sin`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Identifier {
  readonly _tag: "Identifier"
  readonly name: string
}

/**
 * A number, as written (`3.14`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Num {
  readonly _tag: "Num"
  readonly value: string
}

/**
 * An operator or punctuation (`+`, `=`, `∑`, `(`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Operator {
  readonly _tag: "Operator"
  readonly op: string
}

/**
 * Upright text inside maths.
 *
 * @since 0.9.0
 * @category models
 */
export interface Text {
  readonly _tag: "Text"
  readonly text: string
}

/**
 * Horizontal space.
 *
 * @since 0.9.0
 * @category models
 */
export interface Space {
  readonly _tag: "Space"
  readonly width: SpaceWidth
}

/**
 * The widths of `Space`: TeX's `\,`, `\:`, `\;`, `\quad` and `\qquad`.
 *
 * @since 0.9.0
 * @category models
 */
export type SpaceWidth = "thin" | "medium" | "thick" | "quad" | "qquad"

/**
 * A sequence, written as a group (`{…}`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Row {
  readonly _tag: "Row"
  readonly children: ReadonlyArray<MathNode>
}

/**
 * A fraction.
 *
 * @since 0.9.0
 * @category models
 */
export interface Frac {
  readonly _tag: "Frac"
  readonly num: MathNode
  readonly den: MathNode
}

/**
 * A square root.
 *
 * @since 0.9.0
 * @category models
 */
export interface Sqrt {
  readonly _tag: "Sqrt"
  readonly body: MathNode
}

/**
 * An nth root.
 *
 * @since 0.9.0
 * @category models
 */
export interface Root {
  readonly _tag: "Root"
  readonly body: MathNode
  readonly index: MathNode
}

/**
 * A subscript.
 *
 * @since 0.9.0
 * @category models
 */
export interface Sub {
  readonly _tag: "Sub"
  readonly base: MathNode
  readonly sub: MathNode
}

/**
 * A superscript.
 *
 * @since 0.9.0
 * @category models
 */
export interface Sup {
  readonly _tag: "Sup"
  readonly base: MathNode
  readonly sup: MathNode
}

/**
 * A subscript and a superscript.
 *
 * @since 0.9.0
 * @category models
 */
export interface SubSup {
  readonly _tag: "SubSup"
  readonly base: MathNode
  readonly sub: MathNode
  readonly sup: MathNode
}

/**
 * An accent over an expression (`x̂`, `v⃗`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Accent {
  readonly _tag: "Accent"
  readonly base: MathNode
  readonly accent: AccentKind
}

/**
 * The accents: TeX's `\hat`, `\bar`, `\vec`, `\tilde`, `\dot` and `\ddot`.
 *
 * @since 0.9.0
 * @category models
 */
export type AccentKind = "hat" | "bar" | "vec" | "tilde" | "dot" | "ddot"

/**
 * An expression between stretchy delimiters (`\left( … \right)`); an
 * empty delimiter is TeX's `.`.
 *
 * @since 0.9.0
 * @category models
 */
export interface Fenced {
  readonly _tag: "Fenced"
  readonly open: string
  readonly close: string
  readonly body: MathNode
}

/**
 * A matrix or a cases block, row by row.
 *
 * @since 0.9.0
 * @category models
 */
export interface Matrix {
  readonly _tag: "Matrix"
  readonly kind: MatrixKind
  readonly rows: ReadonlyArray<ReadonlyArray<MathNode>>
}

/**
 * The matrix environments: `matrix`, `pmatrix`, `bmatrix`, `vmatrix`
 * and `cases`.
 *
 * @since 0.9.0
 * @category models
 */
export type MatrixKind = "matrix" | "pmatrix" | "bmatrix" | "vmatrix" | "cases"

/**
 * An expression in a letter style (`\mathbb{R}`).
 *
 * @since 0.9.0
 * @category models
 */
export interface Styled {
  readonly _tag: "Styled"
  readonly variant: Variant
  readonly body: MathNode
}

/**
 * The letter styles: TeX's `\mathrm`, `\mathbf`, `\mathbb`, `\mathcal`
 * and `\mathfrak`.
 *
 * @since 0.9.0
 * @category models
 */
export type Variant = "normal" | "bold" | "double-struck" | "script" | "fraktur"

/**
 * Source that didn't parse, kept as written so nothing is lost; it
 * renders as an error.
 *
 * @since 0.9.0
 * @category models
 */
export interface Unparsed {
  readonly _tag: "Unparsed"
  readonly tex: string
}

const node: Schema.Codec<MathNode> = Schema.suspend(() => MathNode)

/**
 * The schema of `MathNode`, for a document attribute.
 *
 * @since 0.9.0
 * @category schemas
 */
export const MathNode: Schema.Codec<MathNode> = Schema.Union([
  Schema.TaggedStruct("Identifier", { name: Schema.String }),
  Schema.TaggedStruct("Num", { value: Schema.String }),
  Schema.TaggedStruct("Operator", { op: Schema.String }),
  Schema.TaggedStruct("Text", { text: Schema.String }),
  Schema.TaggedStruct("Space", { width: Schema.Literals(["thin", "medium", "thick", "quad", "qquad"]) }),
  Schema.TaggedStruct("Row", { children: Schema.Array(node) }),
  Schema.TaggedStruct("Frac", { num: node, den: node }),
  Schema.TaggedStruct("Sqrt", { body: node }),
  Schema.TaggedStruct("Root", { body: node, index: node }),
  Schema.TaggedStruct("Sub", { base: node, sub: node }),
  Schema.TaggedStruct("Sup", { base: node, sup: node }),
  Schema.TaggedStruct("SubSup", { base: node, sub: node, sup: node }),
  Schema.TaggedStruct("Accent", { base: node, accent: Schema.Literals(["hat", "bar", "vec", "tilde", "dot", "ddot"]) }),
  Schema.TaggedStruct("Fenced", { open: Schema.String, close: Schema.String, body: node }),
  Schema.TaggedStruct("Matrix", {
    kind: Schema.Literals(["matrix", "pmatrix", "bmatrix", "vmatrix", "cases"]),
    rows: Schema.Array(Schema.Array(node))
  }),
  Schema.TaggedStruct("Styled", {
    variant: Schema.Literals(["normal", "bold", "double-struck", "script", "fraktur"]),
    body: node
  }),
  Schema.TaggedStruct("Unparsed", { tex: Schema.String })
])

/**
 * A row of expressions.
 *
 * @since 0.9.0
 * @category constructors
 */
export const row = (children: ReadonlyArray<MathNode>): Row => ({ _tag: "Row", children })
