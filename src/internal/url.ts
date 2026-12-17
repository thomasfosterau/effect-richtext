import * as Option from "effect/Option"

// Browsers drop tab, LF and CR anywhere in a URL, and leading C0 controls
// and spaces, before reading its scheme.
const ignoredAnywhere = /[\t\n\r]/g
// oxlint-disable-next-line no-control-regex -- the URL standard strips leading C0 controls
const leadingControls = /^[\u0000-\u0020]+/
const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/

/** A URL's scheme, lowercased, read the way a browser reads it; none for a relative URL. */
export const schemeOf = (url: string): Option.Option<string> =>
  Option.map(Option.fromNullOr(scheme.exec(url.replace(ignoredAnywhere, "").replace(leadingControls, ""))), (match) =>
    match[1].toLowerCase()
  )
