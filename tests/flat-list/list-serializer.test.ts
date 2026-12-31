// Ported from prosemirror-flat-list (MIT, © 2022 ocavue).
import { describe, expect, it } from "@effect/vitest"
import { ListDOMSerializer, listToDOM, normalizeTaskListElements } from "@thomasfosterau/effect-richtext/FlatList"
import { DOMSerializer } from "@thomasfosterau/effect-richtext/Model"
import { setupTestingEditor } from "./setup.ts"

describe("ListDOMSerializer", () => {
  const {
    add,
    doc,
    p: nodeBuilder,
    bulletList,
    orderedList,
    uncheckedTaskList: taskList,
    expandedToggleList: toggleList,
    schema
  } = setupTestingEditor()

  let editor: ReturnType<typeof add>

  it("can serialize list nodes into <ul>", () => {
    editor = add(doc(bulletList(nodeBuilder("A")), bulletList(nodeBuilder("B"))))

    const serializer = ListDOMSerializer.fromSchema(schema)

    const serialized = serializer.serializeFragment(editor.state.doc.content)
    expect(serialized.querySelectorAll("ul").length).toBe(1)
    expect(serialized.querySelectorAll("ol").length).toBe(0)
    expect(serialized.querySelectorAll("ul > li").length).toBe(2)
    expect(serialized).toMatchInlineSnapshot(`
      <DocumentFragment>
        <ul>
          <li
            class="prosemirror-flat-list"
            data-list-kind="bullet"
          >
            <p>
              A
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="bullet"
          >
            <p>
              B
            </p>
          </li>
        </ul>
      </DocumentFragment>
    `)
  })

  it("can serialize list nodes into <ol>", () => {
    editor = add(doc(orderedList(nodeBuilder("A")), orderedList(nodeBuilder("B"))))

    const serializer = ListDOMSerializer.fromSchema(schema)

    const serialized = serializer.serializeFragment(editor.state.doc.content)

    expect(serialized.querySelectorAll("ul").length).toBe(0)
    expect(serialized.querySelectorAll("ol").length).toBe(1)
    expect(serialized.querySelectorAll("ol > li").length).toBe(2)
    expect(serialized).toMatchInlineSnapshot(`
      <DocumentFragment>
        <ol>
          <li
            class="prosemirror-flat-list"
            data-list-kind="ordered"
          >
            <p>
              A
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="ordered"
          >
            <p>
              B
            </p>
          </li>
        </ol>
      </DocumentFragment>
    `)
  })

  it("can serialize list nodes with different types into a single <ul>", () => {
    editor = add(
      doc(
        bulletList(nodeBuilder("A")),
        taskList(nodeBuilder("B")),
        toggleList(nodeBuilder("C")),

        orderedList(nodeBuilder("D")),

        bulletList(nodeBuilder("D")),
        taskList(nodeBuilder("E")),
        toggleList(nodeBuilder("D"))
      )
    )

    const serializer = ListDOMSerializer.fromSchema(schema)

    const serialized = serializer.serializeFragment(editor.state.doc.content)

    expect(serialized.querySelectorAll("ul").length).toBe(2)
    expect(serialized.querySelectorAll("ol").length).toBe(1)
    expect(serialized.querySelectorAll("ul > li").length).toBe(6)
    expect(serialized.querySelectorAll("ol > li").length).toBe(1)
    expect(serialized).toMatchInlineSnapshot(`
      <DocumentFragment>
        <ul>
          <li
            class="prosemirror-flat-list"
            data-list-kind="bullet"
          >
            <p>
              A
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="task"
          >
            <p>
              B
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="toggle"
          >
            <p>
              C
            </p>
          </li>
        </ul>
        <ol>
          <li
            class="prosemirror-flat-list"
            data-list-kind="ordered"
          >
            <p>
              D
            </p>
          </li>
        </ol>
        <ul>
          <li
            class="prosemirror-flat-list"
            data-list-kind="bullet"
          >
            <p>
              D
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="task"
          >
            <p>
              E
            </p>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-kind="toggle"
          >
            <p>
              D
            </p>
          </li>
        </ul>
      </DocumentFragment>
    `)
  })

  it("can serialize nested list node", () => {
    editor = add(
      doc(
        bulletList(nodeBuilder("A"), orderedList(nodeBuilder("B")), orderedList(nodeBuilder("C"))),
        bulletList(nodeBuilder("D"), orderedList(nodeBuilder("E")), orderedList(nodeBuilder("F")))
      )
    )

    const serializer = ListDOMSerializer.fromSchema(schema)

    const serialized = serializer.serializeFragment(editor.state.doc.content)

    expect(serialized.querySelectorAll("ul").length).toBe(1)
    expect(serialized.querySelectorAll("ol").length).toBe(2)
    expect(serialized.querySelectorAll("ul > li").length).toBe(2)
    expect(serialized.querySelectorAll("ol > li").length).toBe(4)
    expect(serialized).toMatchInlineSnapshot(`
      <DocumentFragment>
        <ul>
          <li
            class="prosemirror-flat-list"
            data-list-collapsable=""
            data-list-kind="bullet"
          >
            <p>
              A
            </p>
            <ol>
              <li
                class="prosemirror-flat-list"
                data-list-kind="ordered"
              >
                <p>
                  B
                </p>
              </li>
              <li
                class="prosemirror-flat-list"
                data-list-kind="ordered"
              >
                <p>
                  C
                </p>
              </li>
            </ol>
          </li>
          <li
            class="prosemirror-flat-list"
            data-list-collapsable=""
            data-list-kind="bullet"
          >
            <p>
              D
            </p>
            <ol>
              <li
                class="prosemirror-flat-list"
                data-list-kind="ordered"
              >
                <p>
                  E
                </p>
              </li>
              <li
                class="prosemirror-flat-list"
                data-list-kind="ordered"
              >
                <p>
                  F
                </p>
              </li>
            </ol>
          </li>
        </ul>
      </DocumentFragment>
    `)
  })
})

describe("normalizeTaskListElements", () => {
  const { add, doc, p: nodeBuilder, bulletList, checkedTaskList, uncheckedTaskList, schema } = setupTestingEditor()

  const serializer = new DOMSerializer(
    {
      ...DOMSerializer.nodesFromSchema(schema),
      list: (node) => listToDOM({ node, nativeList: true })
    },
    DOMSerializer.marksFromSchema(schema)
  )

  it("can move the checkbox into the first paragraph", () => {
    const editor = add(
      doc(
        checkedTaskList(nodeBuilder("A"), nodeBuilder("B")),
        uncheckedTaskList(nodeBuilder("C"), bulletList(nodeBuilder("D")))
      )
    )

    const serialized = normalizeTaskListElements(serializer.serializeFragment(editor.state.doc.content))

    expect(serialized.querySelectorAll(".list-marker").length).toBe(0)
    expect(serialized.querySelectorAll(".list-content").length).toBe(0)
    expect(serialized.querySelectorAll("li > p").length).toBe(4)
    expect(serialized.querySelectorAll("li > p:first-child > input:first-child").length).toBe(2)
    expect(serialized.querySelectorAll("input[checked]").length).toBe(1)
    expect(serialized.textContent).toBe("ABCD")
  })
})
