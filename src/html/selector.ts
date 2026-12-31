/**
 * CSS selector matching for the standalone DOM: type, universal, id,
 * class and attribute selectors, `:not()`, `:first-child`,
 * `:last-child`, `:only-child`, `:empty`, and the descendant, child and
 * sibling combinators.
 */
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import type { SElement, SNode } from "./dom.ts"

/** A compiled selector. @internal */
export type Selector = (el: SElement) => boolean

type Simple = (el: SElement) => boolean
type Combinator = " " | ">" | "+" | "~"
interface Compound {
  readonly test: Simple
  // How this compound relates to the one before it (on its left).
  readonly combinator: Combinator
}

const cache = new Map<string, Selector>()

/** Compile a selector list, throwing a `SyntaxError` for one it can't read. @internal */
export function compileSelector(selector: string): Selector {
  const cached = cache.get(selector)
  if (cached) return cached
  const compiled = new SelectorReader(selector).readList()
  cache.set(selector, compiled)
  return compiled
}

const isElement = (node: SNode | null): node is SElement => node !== null && node.nodeType === 1

const elementSiblings = (el: SElement): ReadonlyArray<SElement> => (el.parentNode ? el.parentNode.children : [el])

function previousElement(el: SElement): SElement | null {
  const siblings = elementSiblings(el)
  return siblings[siblings.indexOf(el) - 1] ?? null
}

function parentElement(el: SElement): SElement | null {
  const parent = el.parentNode
  return isElement(parent) ? parent : null
}

// Whether `pred` holds for any element reached by repeatedly stepping from `el`.
function someAncestorOrSibling(
  el: SElement,
  step: (el: SElement) => SElement | null,
  pred: (el: SElement) => boolean
): boolean {
  const next = step(el)
  return next !== null && (pred(next) || someAncestorOrSibling(next, step, pred))
}

function matchFrom(compounds: ReadonlyArray<Compound>, index: number, el: SElement): boolean {
  const compound = compounds[index]
  if (!compound.test(el)) return false
  if (index === 0) return true
  const combinator = compound.combinator
  if (combinator === ">") {
    const parent = el.parentNode
    return isElement(parent) && matchFrom(compounds, index - 1, parent)
  }
  if (combinator === "+") {
    const prev = previousElement(el)
    return prev !== null && matchFrom(compounds, index - 1, prev)
  }
  if (combinator === "~")
    return someAncestorOrSibling(el, previousElement, (prev) => matchFrom(compounds, index - 1, prev))
  return someAncestorOrSibling(el, parentElement, (parent) => matchFrom(compounds, index - 1, parent))
}

const attrTests = {
  "=": (left, entry) => left === entry,
  "~=": (left, entry) => entry !== "" && left.split(/\s+/).includes(entry),
  "|=": (left, entry) => left === entry || left.startsWith(entry + "-"),
  "^=": (left, entry) => entry !== "" && left.startsWith(entry),
  "$=": (left, entry) => entry !== "" && left.endsWith(entry),
  "*=": (left, entry) => entry !== "" && left.includes(entry)
} satisfies Record<string, (actual: string, expected: string) => boolean>

const pseudoClasses = {
  "first-child": (el: SElement) => elementSiblings(el)[0] === el,
  "last-child": (el: SElement) => {
    const siblings = elementSiblings(el)
    return siblings[siblings.length - 1] === el
  },
  "only-child": (el: SElement) => elementSiblings(el).length === 1,
  empty: (el: SElement) =>
    el.childNodes.every((child) => child.nodeType !== 1 && (child.nodeType !== 3 || child.textContent === ""))
} satisfies Record<string, Simple>

const identifier = /^-?(?:[_a-zA-Z\u00a0-\uffff]|\\.)(?:[-\w\u00a0-\uffff]|\\.)*/

class SelectorReader {
  pos = 0

  constructor(readonly text: string) {}

  fail(): never {
    throw new SyntaxError(`'${this.text}' is not a valid selector`)
  }

  skipSpace(): boolean {
    const start = this.pos
    while (/\s/.test(this.text.charAt(this.pos))) this.pos++
    return this.pos > start
  }

  eat(token: string): boolean {
    if (this.text.startsWith(token, this.pos)) {
      this.pos += token.length
      return true
    }
    return false
  }

  readIdentifier(): string {
    const match = identifier.exec(this.text.slice(this.pos))
    if (!match) this.fail()
    this.pos += match[0].length
    return match[0].replace(/\\(.)/g, "$1")
  }

  readList(): Selector {
    const alternatives: Array<Selector> = []
    do {
      this.skipSpace()
      alternatives.push(this.readComplex())
      this.skipSpace()
    } while (this.eat(","))
    if (this.pos < this.text.length) this.fail()
    return alternatives.length === 1 ? alternatives[0] : (el) => alternatives.some((alt) => alt(el))
  }

  readComplex(): Selector {
    const compounds: Array<Compound> = [{ test: this.readCompound(), combinator: " " }]
    for (;;) {
      const spaced = this.skipSpace()
      const next = this.text.charAt(this.pos)
      let combinator: Combinator
      if (next === ">" || next === "+" || next === "~") {
        this.pos++
        this.skipSpace()
        combinator = next
      } else if (spaced && next !== "" && next !== "," && next !== ")") {
        combinator = " "
      } else {
        break
      }
      compounds.push({ test: this.readCompound(), combinator })
    }
    return (el) => matchFrom(compounds, compounds.length - 1, el)
  }

  readCompound(): Simple {
    const tests: Array<Simple> = []
    const universal = this.eat("*")
    if (universal) {
      // Matches anything.
    } else if (identifier.test(this.text.slice(this.pos))) {
      const name = this.readIdentifier().toLowerCase()
      tests.push((el) => el.localName.toLowerCase() === name)
    }
    for (;;) {
      if (this.eat("#")) {
        const id = this.readIdentifier()
        tests.push((el) => el.getAttribute("id") === id)
      } else if (this.eat(".")) {
        const name = this.readIdentifier()
        tests.push((el) => el.classList.contains(name))
      } else if (this.eat("[")) {
        tests.push(this.readAttribute())
      } else if (this.eat(":not(")) {
        const inner = this.readNested()
        tests.push((el) => !inner(el))
      } else if (this.eat(":")) {
        const pseudo = Option.getOrUndefined(
          Record.get<string, Simple>(pseudoClasses, this.readIdentifier().toLowerCase())
        )
        if (!pseudo) this.fail()
        tests.push(pseudo)
      } else {
        break
      }
    }
    if (!tests.length && !universal) this.fail()
    return (el) => tests.every((test) => test(el))
  }

  readNested(): Selector {
    const alternatives: Array<Selector> = []
    do {
      this.skipSpace()
      alternatives.push(this.readComplex())
      this.skipSpace()
    } while (this.eat(","))
    if (!this.eat(")")) this.fail()
    return (el) => alternatives.some((alt) => alt(el))
  }

  readAttribute(): Simple {
    this.skipSpace()
    const name = this.readIdentifier()
    this.skipSpace()
    const op = /^[~|^$*]?=/.exec(this.text.slice(this.pos))
    if (!op) {
      if (!this.eat("]")) this.fail()
      return (el) => el.hasAttribute(name)
    }
    this.pos += op[0].length
    this.skipSpace()
    let value: string
    const quote = this.text.charAt(this.pos)
    if (quote === '"' || quote === "'") {
      const end = this.text.indexOf(quote, this.pos + 1)
      if (end < 0) this.fail()
      value = this.text.slice(this.pos + 1, end)
      this.pos = end + 1
    } else {
      value = this.readIdentifier()
    }
    this.skipSpace()
    const insensitive = this.eat("i") || this.eat("I")
    this.skipSpace()
    if (!this.eat("]")) this.fail()
    const test = Option.getOrUndefined(
      Record.get<string, (actual: string, expected: string) => boolean>(attrTests, op[0])
    )
    if (!test) this.fail()
    const expected = insensitive ? value.toLowerCase() : value
    return (el) => {
      const actual = el.getAttribute(name)
      return actual !== null && test(insensitive ? actual.toLowerCase() : actual, expected)
    }
  }
}
