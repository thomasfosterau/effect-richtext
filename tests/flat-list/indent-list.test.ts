// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { createIndentListCommand } from "@thomasfosterau/effect-richtext/FlatList"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { setupTestingEditor } from "./setup.ts"

describe("indentList", () => {
  const testingEditor = setupTestingEditor()
  const markdown = testingEditor.markdown

  const indentList = createIndentListCommand()
  const strictIndentList = createIndentListCommand({
    strict: true
  })

  it("can indent a list node and append it to the previous list node", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A<a>2
      `,
      markdown`
        - A1
          - A<a>2
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - ## A<a>2
      `,
      markdown`
        - A1
          - ## A<a>2
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - > ## A<a>2
      `,
      markdown`
        - A1
          - > ## A<a>2
      `
    )
  })

  it("can indent multiple list nodes and append them to the previous list node", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2<a>
        - A3<b>
      `,
      markdown`
        - A1
          - A2<a>
          - A3<b>
      `
    )
  })

  it("should not wrap a paragraph with a new list node when it will bring a new visual bullet", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2a

          A2b<a>
      `,
      markdown`
        - A1

        - A2a

          A2b<a>
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2a

          A2b<a>

          A2c
      `,
      markdown`
        - A1

        - A2a

          A2b<a>

          A2c
      `
    )
  })

  it("can indent a paragraph and append it to the previous sibling list node", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2a
          - B1

          A2b<a>
      `,
      markdown`
        - A1

        - A2a
          - B1

            A2b<a>
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2a
          - B1

          A2b<a>
          - B2
      `,
      markdown`
        - A1

        - A2a
          - B1

            A2b<a>

          - B2
      `
    )
  })

  it("can only indent selected part when the selection across multiple depth of a nested lists", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1a
          - B1a
            - C1

            B1b<a>

          A1b<b>
      `,
      markdown`
        - A1a
          - B1a
            - C1

              B1b<a>

            A1b<b>
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1a
          - B1a
            - C1

            B1b<a>

          - B2

          - B3

          - B4

          A1b<b>
      `,
      markdown`
        - A1a
          - B1a
            - C1

              B1b<a>

            - B2

            - B3

            - B4

            A1b<b>
      `
    )
  })

  it("can indent multiple list nodes and append them to the previous list node", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A<a>2
        - A<b>3
      `,
      markdown`
        - A1
          - A<a>2
          - A<b>3
      `
    )
  })

  it("can add ambitious indentations", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
          - B<a>2
      `,
      markdown`
        - A1
          - - B<a>2
      `
    )
  })

  it("can add ambitious indentations at the start of the document", () => {
    testingEditor.applyCommand(
      indentList,
      testingEditor.doc(testingEditor.bulletList(testingEditor.p("A<a>"))),
      testingEditor.doc(testingEditor.bulletList(testingEditor.bulletList(testingEditor.p("A<a>"))))
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - B<a>
          - D
          - E
      `,
      markdown`
        - - B<a>
          - D
          - E
      `
    )
  })

  it("can split the list when necessary", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
          - B<a>2a

            B2b

            B2c
      `,
      markdown`
        - A1
          - - B<a>2a

          - B2b

            B2c
      `
    )
  })

  it("can keep attributes", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - [ ] A1
        - [x] A<a>2
      `,
      markdown`
        - [ ] A1
          - [x] A<a>2
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        1. A1

        2. A<a>2
           - B1
      `,
      markdown`
        1. A1
           1. A<a>2
           - B1
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - [x] A1
          - B1
        - [x] A<a>2
          1. B2
      `,
      markdown`
        - [x] A1
          - B1
          - [x] A<a>2
          1. B2
      `
    )
  })

  it("can keep the indentation of sub list nodes", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - A2
        - A3<a>
          - B1
          - B2
          - B3
      `,
      markdown`
        - A1
        - A2
          - A3<a>
          - B1
          - B2
          - B3
      `
    )
  })

  it("can move all collapsed content", () => {
    testingEditor.applyCommand(
      indentList,
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.bulletList(testingEditor.p("A2")),
        testingEditor.collapsedToggleList(
          testingEditor.p("A3<a>"),
          testingEditor.bulletList(testingEditor.p("B1")),
          testingEditor.bulletList(testingEditor.p("B2")),
          testingEditor.bulletList(testingEditor.p("B3"))
        )
      ),
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.bulletList(
          testingEditor.p("A2"),
          testingEditor.collapsedToggleList(
            testingEditor.p("A3<a>"),
            testingEditor.bulletList(testingEditor.p("B1")),
            testingEditor.bulletList(testingEditor.p("B2")),
            testingEditor.bulletList(testingEditor.p("B3"))
          )
        )
      )
    )
  })

  it("can expand a collapsed list node if something is indent into it", () => {
    testingEditor.applyCommand(
      indentList,
      testingEditor.doc(
        testingEditor.collapsedToggleList(
          testingEditor.p("A1"),
          testingEditor.bulletList(testingEditor.p("B1")),
          testingEditor.bulletList(testingEditor.p("B2")),
          testingEditor.bulletList(testingEditor.p("B3"))
        ),
        testingEditor.p("<a>")
      ),
      testingEditor.doc(
        testingEditor.expandedToggleList(
          testingEditor.p("A1"),
          testingEditor.bulletList(testingEditor.p("B1")),
          testingEditor.bulletList(testingEditor.p("B2")),
          testingEditor.bulletList(testingEditor.p("B3")),
          testingEditor.p("<a>")
        )
      )
    )
  })

  it("can keep the indentation of sub list nodes when moving multiple list", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
        - <a>A2
        - A3<b>
          - B1
          - B2
          - B3
      `,
      markdown`
        - A1
          - <a>A2
          - A3<b>
          - B1
          - B2
          - B3
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
          - B1
        - A2<a>
          - B2<b>
            - C1
      `,
      markdown`
        - A1
          - B1
          - A2<a>
            - B2<b>
            - C1
      `
    )
  })

  it("can keep the indentation of siblings around the indented item", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

        - A2<a>

          A2
      `,
      markdown`
        - A1
          - A2<a>

          A2
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

        - A2<a>

          A2
          - B1
      `,
      markdown`
        - A1
          - A2<a>

          A2
          - B1
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

        - A2
          - B1

          A2<a>

          A2
          - B1
      `,
      markdown`
        - A1

        - A2
          - B1

            A2<a>

          A2
          - B1
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

          A1

        - <a>A2
      `,
      markdown`
        - A1

          A1
          - <a>A2
      `
    )
  })

  it("can indent a paragraph that not inside a list node", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

        P1<a>
      `,
      markdown`
        - A1

          P1<a>
      `
    )

    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1

        P1<a>

        P2<b>

        P3
      `,
      markdown`
        - A1

          P1<a>

          P2<b>

        P3
      `
    )
  })

  it("can accept custom positions", () => {
    testingEditor.applyCommand(
      createIndentListCommand({ from: 13, to: 17 }),
      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(/*1*/ testingEditor.p("A1") /*5*/),
        /*6*/
        testingEditor.bulletList(/*7*/ testingEditor.p("A2<a>") /*11*/),
        /*12*/
        testingEditor.bulletList(/*13*/ testingEditor.p("A3") /*17*/)
        /*18*/
      ),
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.bulletList(testingEditor.p("A2"), testingEditor.bulletList(testingEditor.p("A3")))
      )
    )

    testingEditor.applyCommand(
      createIndentListCommand({ from: 10, to: 17 }),
      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(/*1*/ testingEditor.p("A1") /*5*/),
        /*6*/
        testingEditor.bulletList(/*7*/ testingEditor.p("A2<a>") /*11*/),
        /*12*/
        testingEditor.bulletList(/*13*/ testingEditor.p("A3") /*17*/)
        /*18*/
      ),
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A1"),
          testingEditor.bulletList(testingEditor.p("A2")),
          testingEditor.bulletList(testingEditor.p("A3"))
        )
      )
    )
  })

  it("can handle some complex nested lists", () => {
    testingEditor.applyCommand(
      indentList,
      markdown`
        - A1
          - B1
          - <a>B2
        - A2
          - B3
            - C1<b>
              - D1
          - B4
      `,
      markdown`
        - A1
          - B1
            - <a>B2
          - A2
            - B3
              - C1<b>
              - D1
          - B4
      `
    )
  })

  const countSteps = (doc: Node<any>, expected: Node<any>) => {
    testingEditor.add(doc)
    const [applied, [tr]] = testingEditor.capture(createIndentListCommand())
    expect(applied).toBe(true)
    expect(tr.doc.toJSON()).toEqual(expected.toJSON())
    return tr.steps.length
  }

  it("only needs one step for some of the most comment indent action", () => {
    expect(
      countSteps(
        markdown`
          - A1
          - A2<a>
        `,
        markdown`
          - A1
            - A2<a>
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          - A1
          - [ ] A2<a>
          - [x] A3
        `,
        markdown`
          - A1
            - [ ] A2<a>
          - [x] A3
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          1. A1
          2. <a>A2
          3. A3<b>
          4. A4
        `,
        markdown`
          1. A1
             1. <a>A2
             2. A3<b>
          2. A4
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          1. A1
             - B1
             - <a>B2
             - B3
             - B4<b>
        `,
        markdown`
          1. A1
             - B1
               - <a>B2
               - B3
               - B4<b>
        `
      )
    ).toBe(1)

    // For more complex (and less common) cases, more steps is acceptable
    expect(
      countSteps(
        markdown`
          - A1
            - B1
              - C1
                - D1

                  D1b

                - <a>D2

                C1b

                C1c

            - B2
              - C2

          - A2

          - A3
            - B3

              B3b

            - B4<b>

            A3b
        `,
        markdown`
          - A1
            - B1
              - C1
                - D1

                  D1b
                  - <a>D2

                  C1b

                  C1c

              - B2
                - C2

            - A2

            - A3
              - B3

                B3b

              - B4<b>

            A3b
        `
      )
    ).toBeGreaterThan(1)
  })

  it("should not indent a block without a previous list sibling in strict mode", () => {
    testingEditor.applyCommand(
      strictIndentList,
      testingEditor.doc(testingEditor.bulletList(testingEditor.p("A<a>"))),
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - B<a>
          - D
          - E
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        X

        - B<a>
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A
          - B<a>
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        1. A<a>
        2. B
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - [ ] A<a>
        - [x] B
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      testingEditor.doc(
        testingEditor.expandedToggleList(testingEditor.p("B"), testingEditor.bulletList(testingEditor.p("C<a>")))
      ),
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      testingEditor.doc(
        testingEditor.collapsedToggleList(testingEditor.p("B<a>"), testingEditor.bulletList(testingEditor.p("C")))
      ),
      null
    )

    // A pre-existing hidden wrapper is left alone.
    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - - B<a>
        - C
      `,
      null
    )
  })

  it("should not indent multiple list nodes when the first one has no previous list sibling", () => {
    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A
          - B<a>
        - C<b>
      `,
      null
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A<a>
        - B<b>
      `,
      null
    )
  })

  it("should not split the list in strict mode", () => {
    const before = markdown`
      - A1
        - B<a>2a

          B2b

          B2c
    `
    testingEditor.add(before)
    const [result, dispatched] = testingEditor.capture(strictIndentList)
    expect(result).toBe(false)
    expect(dispatched).toEqual([])
    expect(testingEditor.editor.state.doc.toJSON()).toEqual(before.toJSON())
  })

  it("can indent list nodes into the previous list sibling in strict mode", () => {
    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A
        - B<a>
      `,
      markdown`
        - A
          - B<a>
      `
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A
        - B<a>
          - D
          - E
      `,
      markdown`
        - A
          - B<a>
          - D
          - E
      `
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - A
        - B<a>
        - C<b>
      `,
      markdown`
        - A
          - B<a>
          - C<b>
      `
    )

    // A pre-existing hidden wrapper is left alone.
    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - - B

        X

        - Y
        - Z<a>
      `,
      markdown`
        - - B

        X

        - Y
          - Z<a>
      `
    )
  })

  it("can keep attributes in strict mode", () => {
    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        1. A
        2. B<a>
      `,
      markdown`
        1. A
           1. B<a>
      `
    )

    testingEditor.applyCommand(
      strictIndentList,
      markdown`
        - [ ] A
        - [x] B<a>
      `,
      markdown`
        - [ ] A
          - [x] B<a>
      `
    )
  })

  it("can expand a collapsed list node if something is indent into it in strict mode", () => {
    // Same as without the option: the target toggle becomes expanded.
    testingEditor.applyCommand(
      strictIndentList,
      testingEditor.doc(
        testingEditor.collapsedToggleList(testingEditor.p("A")),
        testingEditor.collapsedToggleList(testingEditor.p("B<a>"), testingEditor.bulletList(testingEditor.p("C")))
      ),
      testingEditor.doc(
        testingEditor.expandedToggleList(
          testingEditor.p("A"),
          testingEditor.collapsedToggleList(testingEditor.p("B<a>"), testingEditor.bulletList(testingEditor.p("C")))
        )
      )
    )
  })

  it("can accept custom positions in strict mode", () => {
    testingEditor.applyCommand(
      createIndentListCommand({ strict: true, from: 13, to: 17 }),
      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(/*1*/ testingEditor.p("A1") /*5*/),
        /*6*/
        testingEditor.bulletList(/*7*/ testingEditor.p("A2") /*11*/),
        /*12*/
        testingEditor.bulletList(/*13*/ testingEditor.p("A3<a>") /*17*/)
        /*18*/
      ),
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.bulletList(testingEditor.p("A2"), testingEditor.bulletList(testingEditor.p("A3<a>")))
      )
    )

    testingEditor.applyCommand(
      createIndentListCommand({ strict: true, from: 1, to: 5 }),
      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(/*1*/ testingEditor.p("A1") /*5*/),
        /*6*/
        testingEditor.bulletList(/*7*/ testingEditor.p("A2") /*11*/),
        /*12*/
        testingEditor.bulletList(/*13*/ testingEditor.p("A3<a>") /*17*/)
        /*18*/
      ),
      null
    )

    testingEditor.applyCommand(
      createIndentListCommand({ strict: true, from: 1, to: 11 }),
      testingEditor.doc(
        /*0*/
        testingEditor.bulletList(/*1*/ testingEditor.p("A1") /*5*/),
        /*6*/
        testingEditor.bulletList(/*7*/ testingEditor.p("A2") /*11*/),
        /*12*/
        testingEditor.bulletList(/*13*/ testingEditor.p("A3<a>") /*17*/)
        /*18*/
      ),
      null
    )
  })
})
