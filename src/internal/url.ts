import * as Option from "effect/Option"

// Browsers drop tab, LF and CR anywhere in a URL, and leading C0 controls
// and spaces, before reading its scheme.
const ignoredAnywhere = /[\t\n\r]/g
// oxlint-disable-next-line no-control-regex -- the URL standard strips leading C0 controls
const leadingControls = /^[\u0000-\u0020]+/
const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/

const normalized = (url: string): string => url.replace(ignoredAnywhere, "").replace(leadingControls, "")

/** A URL's scheme, lowercased, read the way a browser reads it; none for a relative URL. */
export const schemeOf = (url: string): Option.Option<string> =>
  Option.map(Option.fromNullOr(scheme.exec(normalized(url))), (match) => match[1].toLowerCase())

export const dataMimeTypeOf = (url: string): Option.Option<string> =>
  Option.map(Option.fromNullOr(/^data:([^,]*),/i.exec(normalized(url))), (match) =>
    match[1].split(";", 1)[0].trim().toLowerCase()
  )

/**
 * A Markdown link destination, escaped: spaces and control characters
 * end a destination, and `<` opens the angle-bracket form, so they are
 * percent-encoded or escaped.
 */
export const escapeDestination = (url: string): string =>
  url.replace(/[\\()"<>]/g, "\\$&").replace(
    // oxlint-disable-next-line no-control-regex -- control characters are what it encodes
    /[\u0000-\u0020\u007f]/g,
    (character) => "%" + character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")
  )
