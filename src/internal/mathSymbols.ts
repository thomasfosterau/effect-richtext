// TeX command names and the characters they stand for.
import * as Array from "effect/Array"
import * as HashSet from "effect/HashSet"
import type * as Option from "effect/Option"
import * as Record from "effect/Record"
import * as Result from "effect/Result"

/**
 * A lookup table keyed by name.
 *
 * @internal
 */
export type Table<V = string> = Record.ReadonlyRecord<string, V>

/** @internal */
export const lookup = <V>(table: Table<V>, key: string): Option.Option<V> => Record.get(table, key)

export const greek = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ϵ",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  varpi: "ϖ",
  rho: "ρ",
  varrho: "ϱ",
  sigma: "σ",
  varsigma: "ς",
  tau: "τ",
  upsilon: "υ",
  phi: "ϕ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  infty: "∞",
  partial: "∂",
  nabla: "∇",
  emptyset: "∅",
  ell: "ℓ",
  hbar: "ℏ",
  aleph: "ℵ"
} satisfies Table

export const operators = {
  times: "×",
  cdot: "⋅",
  div: "÷",
  pm: "±",
  mp: "∓",
  ast: "∗",
  circ: "∘",
  bullet: "∙",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  sim: "∼",
  simeq: "≃",
  cong: "≅",
  propto: "∝",
  ll: "≪",
  gg: "≫",
  in: "∈",
  notin: "∉",
  ni: "∋",
  subset: "⊂",
  supset: "⊃",
  subseteq: "⊆",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  setminus: "∖",
  land: "∧",
  wedge: "∧",
  lor: "∨",
  vee: "∨",
  neg: "¬",
  lnot: "¬",
  forall: "∀",
  exists: "∃",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  implies: "⟹",
  iff: "⟺",
  mapsto: "↦",
  mid: "∣",
  parallel: "∥",
  perp: "⊥",
  oplus: "⊕",
  otimes: "⊗",
  sum: "∑",
  prod: "∏",
  coprod: "∐",
  int: "∫",
  iint: "∬",
  iiint: "∭",
  oint: "∮",
  bigcup: "⋃",
  bigcap: "⋂",
  cdots: "⋯",
  ldots: "…",
  dots: "…",
  vdots: "⋮",
  ddots: "⋱",
  langle: "⟨",
  rangle: "⟩",
  lfloor: "⌊",
  rfloor: "⌋",
  lceil: "⌈",
  rceil: "⌉",
  vert: "|",
  Vert: "‖",
  lbrace: "{",
  rbrace: "}",
  prime: "′"
} satisfies Table

// Named functions, set upright.
export const functions: ReadonlyArray<string> = [
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "liminf",
  "limsup",
  "max",
  "min",
  "sup",
  "inf",
  "det",
  "dim",
  "ker",
  "deg",
  "gcd",
  "arg",
  "Pr"
]

export const spaces = { ",": "thin", ":": "medium", ";": "thick", quad: "quad", qquad: "qquad" } as const

export const spaceCommands = { thin: "\\,", medium: "\\:", thick: "\\;", quad: "\\quad ", qquad: "\\qquad " } as const

export const spaceWidths = {
  thin: "0.1667em",
  medium: "0.2222em",
  thick: "0.2778em",
  quad: "1em",
  qquad: "2em"
} as const

export const accents = { hat: "^", bar: "¯", vec: "→", tilde: "~", dot: "˙", ddot: "¨" } as const

export const variants = {
  mathrm: "normal",
  mathbf: "bold",
  mathbb: "double-struck",
  mathcal: "script",
  mathfrak: "fraktur"
} as const

export const variantCommands = {
  normal: "mathrm",
  bold: "mathbf",
  "double-struck": "mathbb",
  script: "mathcal",
  fraktur: "mathfrak"
} as const

export const matrixFences = {
  matrix: ["", ""],
  pmatrix: ["(", ")"],
  bmatrix: ["[", "]"],
  vmatrix: ["|", "|"],
  cases: ["{", ""]
} as const

// The characters TeX writes as a command, for printing. Where several
// commands give one character, the one listed first wins.
const aliases = HashSet.make(
  "le",
  "ge",
  "ne",
  "wedge",
  "vee",
  "lnot",
  "rightarrow",
  "dots",
  "vert",
  "lbrace",
  "rbrace",
  "ast",
  "prime"
)

export const commandFor: Table = Record.fromEntries([
  ...Array.map(Record.toEntries(greek), ([name, char]) => [char, name] as const),
  ...Array.filterMap(Record.toEntries(operators), ([name, char]) =>
    HashSet.has(aliases, name) ? Result.failVoid : Result.succeed([char, name] as const)
  )
])
