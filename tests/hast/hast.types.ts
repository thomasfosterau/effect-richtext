// Compile-time assertions for `/Hast`: its trees are `@types/hast`'s.
// `vp run check` type-checks this file; it is never executed.
import type * as HastTypes from "hast"
import type * as Hast from "@thomasfosterau/effect-richtext/Hast"

declare const theirs: HastTypes.Root
declare const ours: Hast.Root

export const read: Hast.Root = theirs
export const written: HastTypes.Root = ours
