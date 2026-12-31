// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, it } from "@effect/vitest"
import { withAutoFixList } from "../../src/flat-list/autofix.ts"
import { setupTestingEditor, syncCommand } from "./setup.ts"

describe("autoJoinList", () => {
  const testingEditor = setupTestingEditor()

  it("should join two lists", () => {
    const command = withAutoFixList(
      syncCommand((state, dispatch) => {
        const schema = state.schema
        dispatch?.(state.tr.replaceWithUnsafe(8, 9, schema.textUnsafe("C")))
        return true
      })
    )

    testingEditor.applyCommand(
      command,

      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(
          /*1*/
          testingEditor.p(/*2*/ "A" /*3*/)
          /*4*/
        ),
        /*5*/
        testingEditor.bulletList(
          /*6*/
          testingEditor.bulletList(
            /*7*/
            testingEditor.p(/*8*/ "B" /*9*/)
            /*10*/
          )
        )
      ),

      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.bulletList(
            //
            testingEditor.p("C")
          )
        )
      )
    )
  })
})
