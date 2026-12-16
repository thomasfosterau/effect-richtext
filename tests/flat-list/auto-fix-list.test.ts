// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, it } from "@effect/vitest"
import { withAutoFixList } from "../../src/flat-list/autofix.ts"
import { setupTestingEditor, syncCommand } from "./setup.ts"

describe("autoJoinList", () => {
  const t = setupTestingEditor()

  it("should join two lists", () => {
    const command = withAutoFixList(
      syncCommand((state, dispatch) => {
        const schema = state.schema
        dispatch?.(state.tr.replaceWithUnsafe(8, 9, schema.textUnsafe("C")))
        return true
      })
    )

    t.applyCommand(
      command,

      t.doc(
        /*0*/
        t.bulletList(
          /*1*/
          t.p(/*2*/ "A" /*3*/)
          /*4*/
        ),
        /*5*/
        t.bulletList(
          /*6*/
          t.bulletList(
            /*7*/
            t.p(/*8*/ "B" /*9*/)
            /*10*/
          )
        )
      ),

      t.doc(
        t.bulletList(
          t.p("A"),
          t.bulletList(
            //
            t.p("C")
          )
        )
      )
    )
  })
})
