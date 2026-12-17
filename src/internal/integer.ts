// An integer attribute read as browsers read one (leading whitespace, an
// optional sign, then digits, ignoring what follows), or `fallback` when it
// has no digits or is out of the safe range.
export const readIntegerAttribute = (value: string, fallback: number): number => {
  const int = Number.parseInt(value, 10)
  return Number.isSafeInteger(int) ? int : fallback
}
