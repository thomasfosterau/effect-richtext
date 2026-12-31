// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { createDedentListCommand, enterCommand } from "@thomasfosterau/effect-richtext/FlatList"
import type { Node } from "@thomasfosterau/effect-richtext/Model"
import { setupTestingEditor } from "./setup.ts"

describe("dedentList", () => {
  const testingEditor = setupTestingEditor()
  const markdown = testingEditor.markdown

  it("can dedent a list node to outer list", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B<a>1
      `,
      markdown`
        - A1
        - B<a>1
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - - <a>B1
        - A1
      `,
      markdown`
        - B1
        - A1
      `
    )
  })

  it("can dedent a paragraph node to outer list", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1a

            B1b<a>
      `,
      markdown`
        - A1
          - B1a

          B1b<a>
      `
    )
  })

  it("can unwrap a list node", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1<a>

        paragraph
      `,
      markdown`
        A1<a>

        paragraph
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1<a>
        - A2
      `,
      markdown`
        A1<a>

        - A2
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
        - A2<a>
      `,
      markdown`
        - A1

        A2
      `
    )
  })

  it("can unwrap multiple list nodes", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1<a>
        - A2<b>
      `,
      markdown`
        A1

        A2
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
        - A2<a>
        - A3<b>
        - A4
      `,
      markdown`
        - A1

        A2

        A3

        - A4
      `
    )
  })

  it("can keep siblings after the lifted items at the same position", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2<a>

          - B3
            - C1<b>

            B3

          - B4
      `,
      markdown`
        - A1
          - B1

        - B2<a>

        - B3
          - C1<b>

            B3

          - B4
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2<a>

          A1
      `,
      markdown`
        - A1
          - B1

        - B2<a>

          A1
      `
    )
  })

  it("can only dedent selected part when the selection across multiple depth of a nested lists", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2
            - C1<a>

          - B3<b>
      `,
      markdown`
        - A1
          - B1

          - B2

          - C1<a>

        - B3<b>
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2
            - C1<a>

          - B3<b>
            - C2
      `,
      markdown`
        - A1
          - B1

          - B2

          - C1<a>

        - B3<b>
          - - C2
      `
    )
  })

  it("can wrap unselected paragraphs with a list node if necessary", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2<a>

          - B3<b>

            B3

            B3

          - B4
      `,
      markdown`
        - A1
          - B1

        - B2<a>

        - B3<b>
          - B3

            B3

          - B4
      `
    )
  })

  it("can keep the indentation of sub list", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1<a>
            - C1
      `,
      markdown`
        - A1

        - B1<a>
          - - C1
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1<a>
          - B1
      `,
      markdown`
        A1<a>

        - - B1
      `
    )
  })

  it("do nothing when not inside a list", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        Hello<a>

        paragraph
      `,
      markdown`
        Hello<a>

        paragraph
      `
    )
  })

  it("can dedent a nested list item", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - - B1<a>

            B1

          A1
      `,
      markdown`
        - B1
          - B1

          A1
      `
    )
  })

  it("can dedent a blockquote inside a list", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - > A1
          >
          > A2<a>
      `,
      markdown`
        - > A1

          A2<a>
      `
    )
  })

  it("can accept custom positions", () => {
    testingEditor.applyCommand(
      createDedentListCommand({ from: 13, to: 17 }),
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
        //
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.bulletList(testingEditor.p("A2")),
        testingEditor.p("A3")
      )
    )

    testingEditor.applyCommand(
      createDedentListCommand({ from: 10, to: 14 }),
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
        //
        testingEditor.bulletList(testingEditor.p("A1")),
        testingEditor.p("A2"),
        testingEditor.p("A3")
      )
    )
  })

  it("can handle some complex nested lists", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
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

        A2

        - B3
          - C1<b>
            - - D1
          - B4
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A1
          - B1

          - B2
            - C1
              - D1

                D1<a>

        - A2
          - B3
            - C2

              C2
              - D2<b>

              C2

            - C3
      `,
      markdown`
        - A1
          - B1

          - B2
            - C1
              - D1

              D1<a>

        A2

        - B3
          - C2

            C2
            - D2<b>

              C2

            - C3
      `
    )
  })

  const countSteps = (doc: Node<any>, expected: Node<any>) => {
    testingEditor.add(doc)
    const [applied, [tr]] = testingEditor.capture(createDedentListCommand())
    expect(applied).toBe(true)
    expect(tr.doc.toJSON()).toEqual(expected.toJSON())
    return tr.steps.length
  }

  it("only needs one step for some of the most comment indent action", () => {
    expect(
      countSteps(
        markdown`
          - A1
            - B1<a>
        `,
        markdown`
          - A1
          - B1<a>
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          - A1
          - A2<a>
        `,
        markdown`
          - A1

          A2<a>
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          # heading

          - A1<a>
        `,
        markdown`
          # heading

          A1<a>
        `
      )
    ).toBe(1)

    expect(
      countSteps(
        markdown`
          # heading

          - - A1<a>
        `,
        markdown`
          # heading

          - A1<a>
        `
      )
    ).toBe(1)
  })

  it("can keep the depth of trailing siblings with a hidden wrapper by default", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A
          - B<a>
            - C
          - D
      `,
      markdown`
        - A
        - B<a>
          - - C
          - D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A

          X<a>
          - D
          - E
      `,
      markdown`
        - A

        X<a>

        - - - D
            - E
      `
    )
  })

  it("can move trailing siblings up together in strict mode", () => {
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A
          - B<a>
            - C
          - D
      `,
      markdown`
        - A
        - B<a>
          - C
          - D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A

          X<a>
          - D
          - E
      `,
      markdown`
        - A

        X<a>

        - D
        - E
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A
          - B<a>
            - C
              - E
          - D
      `,
      markdown`
        - A
        - B<a>
          - C
            - E
          - D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A
          - B<a>
            - C
              - E
      `,
      markdown`
        - A
        - B<a>
          - C
            - E
      `
    )
  })

  it("can unwrap a list node and move its children up in strict mode", () => {
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A<a>
          - C
      `,
      markdown`
        A<a>

        - C
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A<a>
          - C
        - B
      `,
      markdown`
        A<a>

        - C
        - B
      `
    )
  })

  it("can keep the default result when it has no hidden wrapper", () => {
    // The new list node wraps a paragraph, so its marker is visible.
    const before1 = markdown`
      - A
        - B<a>

          B2
          - C
    `
    const after1 = markdown`
      - A
      - B<a>
        - B2
          - C
    `
    testingEditor.applyCommand(createDedentListCommand(), before1, after1)
    testingEditor.applyCommand(createDedentListCommand({ strict: true }), before1, after1)

    const before2 = markdown`
      - A
        - B<a>
          - C
        - D<b>
    `
    const after2 = markdown`
      - A
      - B<a>
        - C
      - D<b>
    `
    testingEditor.applyCommand(createDedentListCommand(), before2, after2)
    testingEditor.applyCommand(createDedentListCommand({ strict: true }), before2, after2)
  })

  it("can dedent a blockquote inside a list in strict mode", () => {
    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A

          > Q<a>
          >
          > - D
      `,
      markdown`
        - A

          Q<a>

          > - - D
      `
    )

    // Pins a side effect, not a desired behavior: the trailing list leaves the blockquote.
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A

          > Q<a>
          >
          > - D
      `,
      markdown`
        - A

          Q<a>
          - D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand(),
      markdown`
        - A

          > Q1
          >
          > Q2<a>
          >
          > - D
      `,
      markdown`
        - A

          > Q1

          Q2<a>

          > - - D
      `
    )

    // Pins a side effect, not a desired behavior: the trailing list leaves the blockquote.
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - A

          > Q1
          >
          > Q2<a>
          >
          > - D
      `,
      markdown`
        - A

          > Q1

          Q2<a>
          - D
      `
    )
  })

  it("can keep attributes in strict mode", () => {
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        1. A
           1. B<a>
              1. C
           2. D
      `,
      markdown`
        1. A
        2. B<a>
           1. C
           2. D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      markdown`
        - [ ] A
          - [ ] B<a>
            - [x] C
          - [ ] D
      `,
      markdown`
        - [ ] A
        - [ ] B<a>
          - [x] C
          - [ ] D
      `
    )

    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.bulletList(
            testingEditor.p("B<a>"),
            testingEditor.collapsedToggleList(testingEditor.p("C"), testingEditor.bulletList(testingEditor.p("F")))
          ),
          testingEditor.collapsedToggleList(testingEditor.p("D"), testingEditor.bulletList(testingEditor.p("G")))
        )
      ),
      testingEditor.doc(
        testingEditor.bulletList(testingEditor.p("A")),
        testingEditor.bulletList(
          testingEditor.p("B<a>"),
          testingEditor.collapsedToggleList(testingEditor.p("C"), testingEditor.bulletList(testingEditor.p("F"))),
          testingEditor.collapsedToggleList(testingEditor.p("D"), testingEditor.bulletList(testingEditor.p("G")))
        )
      )
    )
  })

  it("should not change Enter in an empty nested list node", () => {
    testingEditor.applyCommand(
      enterCommand,
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.bulletList(testingEditor.p("<a>")),
          testingEditor.bulletList(testingEditor.p("D"))
        )
      ),
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.p("<a>"),
          testingEditor.bulletList(testingEditor.p("D"))
        )
      )
    )

    testingEditor.applyCommand(
      enterCommand,
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.bulletList(testingEditor.p("<a>"), testingEditor.bulletList(testingEditor.p("C"))),
          testingEditor.bulletList(testingEditor.p("D"))
        )
      ),
      testingEditor.doc(
        testingEditor.bulletList(
          testingEditor.p("A"),
          testingEditor.p("<a>"),
          testingEditor.bulletList(testingEditor.p("C")),
          testingEditor.bulletList(testingEditor.p("D"))
        )
      )
    )
  })

  it("can unwrap multiple list nodes with children", () => {
    // Only the selected list nodes are unwrapped. By default, the children of
    // the last one keep their depth inside a hidden wrapper; in strict mode
    // they move one level up.
    const before1 = markdown`
      - A1<a>
        - B1
      - A2<b>
        - B2
    `
    testingEditor.applyCommand(
      createDedentListCommand(),
      before1,
      markdown`
        A1<a>

        - B1

        A2<b>

        - - B2
      `
    )
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      before1,
      markdown`
        A1<a>

        - B1

        A2<b>

        - B2
      `
    )

    const before2 = markdown`
      - A1
      - A2<a>
        - B2
      - A3<b>
        - B3
      - A4
    `
    testingEditor.applyCommand(
      createDedentListCommand(),
      before2,
      markdown`
        - A1

        A2<a>

        - B2

        A3<b>

        - - B3
        - A4
      `
    )
    testingEditor.applyCommand(
      createDedentListCommand({ strict: true }),
      before2,
      markdown`
        - A1

        A2<a>

        - B2

        A3<b>

        - B3
        - A4
      `
    )
  })
})
