import * as String from "effect/String"

// Characters no element or attribute name may contain: ASCII whitespace,
// NUL, and the characters that end or delimit a name in HTML markup.
const forbiddenNameCharacter = /[\t\n\f\r "'/<=>\0]/

/**
 * Whether `name` can be written into HTML markup as an element or attribute
 * name without changing how the markup parses: non-empty, with no ASCII
 * whitespace, NUL, `/`, `>`, `"`, `'`, `=` or `<`. This is a little stricter
 * than the DOM standard's valid local names, as browsers' DOMs are.
 *
 * @internal
 */
export const isValidName = (name: string): boolean => String.isNonEmpty(name) && !forbiddenNameCharacter.test(name)

/**
 * Whether `name` is a valid qualified name for `createElementNS` /
 * `setAttributeNS`: a valid name with at most one colon, and a non-empty
 * prefix and local part around it.
 *
 * @internal
 */
export const isValidQualifiedName = (name: string): boolean => {
  if (!isValidName(name)) return false
  const colon = name.indexOf(":")
  return colon < 0 || (colon > 0 && colon < name.length - 1 && name.indexOf(":", colon + 1) < 0)
}
