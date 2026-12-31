import * as Match from "effect/Match"
import * as Option from "effect/Option"
import * as Record from "effect/Record"
import type { PropertyValue } from "./nodes.ts"

// The names and the kinds of value that `property-information`, which the
// tools for hast share, gives to attributes. Those it doesn't list, or whose
// property is the attribute's own name and holds a string, aren't here, nor
// are event handlers.

type Kind = "booleans" | "commas" | "numbers" | "spaces" | "spacesOrCommas" | "strings"

interface Names extends Partial<Record<Kind, string>> {
  /** Properties whose attributes are hyphenated: `strokeWidth` is `stroke-width`. */
  readonly hyphenated?: string
  /**
   * Whether attributes are case-sensitive, so that one that isn't in `strings`
   * has the property's own name: `pathLength`, not `pathlength`.
   */
  readonly isCased?: boolean
  /** Properties no rule names, by attribute. */
  readonly irregular: Readonly<Record<string, string>>
}

interface Table {
  readonly properties: Record.ReadonlyRecord<string, string>
  readonly attributes: Record.ReadonlyRecord<string, string>
  readonly kinds: Record.ReadonlyRecord<string, Kind>
}

const words = (list = ""): ReadonlyArray<string> => list.split(/\s+/).filter((word) => word !== "")

const aria: Partial<Record<Kind, string>> = {
  strings: `ariaActiveDescendant ariaAutoComplete ariaErrorMessage ariaHasPopup ariaKeyShortcuts ariaMultiLine
    ariaMultiSelectable ariaReadOnly ariaValueText`,
  numbers: `ariaColCount ariaColIndex ariaColSpan ariaLevel ariaPosInSet ariaRowCount ariaRowIndex ariaRowSpan
    ariaSetSize ariaValueMax ariaValueMin ariaValueNow`,
  spaces: `ariaControls ariaDescribedBy ariaDropEffect ariaFlowTo ariaLabelledBy ariaOwns ariaRoleDescription`
}

const xml = {
  class: "className",
  "xlink:actuate": "xLinkActuate",
  "xlink:arcrole": "xLinkArcRole",
  "xlink:href": "xLinkHref",
  "xlink:role": "xLinkRole",
  "xlink:show": "xLinkShow",
  "xlink:title": "xLinkTitle",
  "xlink:type": "xLinkType",
  "xmlns:xlink": "xmlnsXLink",
  "xml:base": "xmlBase",
  "xml:lang": "xmlLang",
  "xml:space": "xmlSpace"
}

const html: Names = {
  strings: `autoCapitalize charSet closedBy colorSpace commandFor contentEditable crossOrigin dateTime dirName encType
    enterKeyHint fetchPriority formAction formEncType formMethod formTarget hrefLang imageSizes imageSrcSet inputMode
    itemId popoverTarget popoverTargetAction referrerPolicy shadowRootMode spellCheck srcDoc srcLang srcSet useMap
    writingSuggestions aLink bgColor borderColor cellPadding cellSpacing charOff classId codeBase codeType frameBorder
    longDesc lowSrc valueType vAlign vLink allowTransparency autoCorrect autoSave`,
  numbers: `cols colSpan height high low maxLength minLength optimum rows rowSpan size span start tabIndex width border
    bottomMargin hSpace leftMargin marginHeight marginWidth rightMargin topMargin vSpace results`,
  booleans: `allowFullScreen allowPaymentRequest allowUserMedia alpha async autoFocus autoPlay checked controls default
    defer disabled download formNoValidate hidden inert isMap itemScope loop multiple muted noModule noValidate open
    playsInline readOnly required reversed scoped seamless selected shadowRootClonable shadowRootCustomElementRegistry
    shadowRootDelegatesFocus shadowRootSerializable typeMustMatch compact declare noResize noHref noShade noWrap
    credentialless disablePictureInPicture disableRemotePlayback`,
  spaces: `acceptCharset accessKey autoComplete blocking className controlsList headers htmlFor httpEquiv itemProp
    itemRef itemType ping rel sandbox archive part`,
  commas: `accept coords exportParts`,
  hyphenated: `acceptCharset httpEquiv`,
  irregular: { ...xml, for: "htmlFor" }
}

const svg: Names = {
  strings: `crossOrigin dataType hrefLang playbackOrder referrerPolicy timelineBegin`,
  numbers: `accentHeight alphabetic amplitude ascent azimuth bias capHeight descent diffuseConstant divisor elevation
    exponent fillOpacity hanging horizAdvX horizOriginX horizOriginY ideographic intercept k k1 k2 k3 k4
    limitingConeAngle mediaSize overlinePosition overlineThickness pathLength pointsAtX pointsAtY pointsAtZ
    specularConstant specularExponent strikethroughPosition strikethroughThickness strokeMiterLimit strokeOpacity
    surfaceScale tabIndex targetX targetY underlinePosition underlineThickness unitsPerEm vAlphabetic vMathematical
    vHanging vIdeographic vertAdvY vertOriginX vertOriginY xHeight`,
  booleans: `download`,
  spaces: `className ping`,
  commas: `g1 g2 glyphName`,
  spacesOrCommas: `about kernelMatrix property rel rev requiredExtensions requiredFeatures requiredFonts requiredFormats
    strokeDashArray systemLanguage typeOf`,
  hyphenated: `accentHeight alignmentBaseline arabicForm baselineShift capHeight clipPath clipRule colorInterpolation
    colorInterpolationFilters colorProfile colorRendering dominantBaseline enableBackground fillOpacity fillRule
    floodColor floodOpacity fontFamily fontSize fontSizeAdjust fontStretch fontStyle fontVariant fontWeight glyphName
    glyphOrientationHorizontal glyphOrientationVertical horizAdvX horizOriginX horizOriginY imageRendering
    letterSpacing lightingColor markerEnd markerMid markerStart maskType navDown navDownLeft navDownRight navLeft
    navNext navPrev navRight navUp navUpLeft navUpRight overlinePosition overlineThickness paintOrder pointerEvents
    renderingIntent shapeRendering stopColor stopOpacity strikethroughPosition strikethroughThickness strokeOpacity
    strokeWidth textAnchor textDecoration textRendering transformOrigin underlinePosition underlineThickness
    unicodeBidi unicodeRange unitsPerEm vAlphabetic vMathematical vectorEffect vHanging vIdeographic vertAdvY
    vertOriginX vertOriginY wordSpacing writingMode xHeight`,
  isCased: true,
  irregular: {
    ...xml,
    tabindex: "tabIndex",
    typeof: "typeOf",
    "panose-1": "panose1",
    "stroke-dasharray": "strokeDashArray",
    "stroke-dashoffset": "strokeDashOffset",
    "stroke-linecap": "strokeLineCap",
    "stroke-linejoin": "strokeLineJoin",
    "stroke-miterlimit": "strokeMiterLimit"
  }
}

const hyphenate = (property: string): string => property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

const ariaAttribute = (property: string): string => `aria-${property.slice(4).toLowerCase()}`

const kinds: ReadonlyArray<Kind> = ["booleans", "commas", "numbers", "spaces", "spacesOrCommas", "strings"]

const makeTable = (names: Names): Table => {
  const attributeOf = (kind: Kind, property: string): string =>
    names.isCased === true && kind !== "strings" ? property : property.toLowerCase()
  const named = kinds.flatMap((kind) =>
    words(names[kind])
      .map((property) => ({ kind, property, attribute: attributeOf(kind, property) }))
      .concat(words(aria[kind]).map((property) => ({ kind, property, attribute: ariaAttribute(property) })))
  )
  const regular = named.map(({ attribute, property }) => [property, attribute] as const)
  // The names a rule gives come last, so that they count.
  const attributes = Record.fromEntries([
    ...regular,
    ...words(names.hyphenated).map((property) => [property, hyphenate(property)] as const),
    ...Record.toEntries(names.irregular).map(([attribute, property]) => [property, attribute] as const)
  ])
  return {
    attributes,
    properties: Record.fromEntries(Record.toEntries(attributes).map(([property, attribute]) => [attribute, property])),
    kinds: Record.fromEntries(named.map(({ kind, property }) => [property, kind]))
  }
}

let tables = Option.none<{ readonly html: Table; readonly svg: Table }>()

// Built on first use, so that importing the module does no work.
const tableFor = (isSvg: boolean): Table => {
  const built = Option.getOrElse(tables, () => ({ html: makeTable(html), svg: makeTable(svg) }))
  tables = Option.some(built)
  return isSvg ? built.svg : built.html
}

const camelCase = (name: string): string => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())

const upperFirst = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

const propertyName = (attribute: string, table: Table): string =>
  Option.getOrElse(Record.get(table.properties, attribute), () => {
    if (/^data-./.test(attribute)) return `data${upperFirst(camelCase(attribute.slice(5)))}`
    return attribute.startsWith("aria-") ? camelCase(attribute) : attribute
  })

const attributeName = (property: string, table: Table): string =>
  Option.getOrElse(Record.get(table.attributes, property), () => {
    if (/^data[A-Z0-9]/.test(property)) return `data${hyphenate(property.slice(4)).replace(/^(?!-)/, "-")}`
    return /^aria[A-Z]/.test(property) ? ariaAttribute(property) : property
  })

const numeric = (value: string): string | number =>
  value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : value

const parseCommas = (value: string): Array<string> => {
  const items = value.split(",").map((item) => item.trim())
  return items.at(-1) === "" ? items.slice(0, -1) : items
}

const parseValue = (attribute: string, property: string, value: string, table: Table): PropertyValue =>
  Match.value(Option.getOrElse(Record.get(table.kinds, property), (): Kind => "strings")).pipe(
    Match.withReturnType<PropertyValue>(),
    Match.when("strings", () => value),
    Match.when("numbers", () => numeric(value)),
    Match.when("booleans", () => (value === "" || value.toLowerCase() === attribute ? true : value)),
    Match.when("spaces", () => [...words(value)]),
    Match.when("spacesOrCommas", () => [...words(value.replaceAll(",", " "))]),
    Match.when("commas", () => (property === "coords" ? parseCommas(value).map(numeric) : parseCommas(value))),
    Match.exhaustive
  )

/**
 * The hast property of an attribute.
 *
 * @internal
 */
export const toProperty = (attribute: string, value: string, isSvg: boolean): readonly [string, PropertyValue] => {
  const table = tableFor(isSvg)
  const property = propertyName(attribute, table)
  return [property, parseValue(attribute, property, value, table)]
}

/**
 * The attribute of a hast property; none for a value that leaves it out.
 *
 * @internal
 */
export const toAttribute = (
  property: string,
  value: PropertyValue,
  isSvg: boolean
): Option.Option<readonly [string, string]> => {
  if (value === null || value === undefined || value === false || Number.isNaN(value)) return Option.none()
  const table = tableFor(isSvg)
  const separator = Option.contains(Record.get(table.kinds, property), "commas") ? ", " : " "
  const text = Array.isArray(value) ? value.join(separator) : value === true ? "" : String(value)
  return Option.some([attributeName(property, table), text])
}
