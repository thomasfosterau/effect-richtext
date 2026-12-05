/** The HTML namespace. @internal */
export const HTML_NS = "http://www.w3.org/1999/xhtml"

/** Elements with no end tag and no content. @internal */
export const voidElements: ReadonlySet<string> = new Set([
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "embed",
  "frame",
  "hr",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
])
