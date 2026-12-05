// prosemirror-model's DOM suite (tests/model/dom.test.ts), run against
// `Html.makeDocument()` in place of happy-dom's document.
import { vi } from "vite-plus/test"
import * as Html from "@thomasfosterau/effect-richtext/Html"

vi.stubGlobal("document", Html.makeDocument())
// The suite checks rendered nodes with `instanceof HTMLElement`, which
// the standalone DOM's elements are not.
vi.stubGlobal("HTMLElement", Object)
await import("../model/dom.test.ts")
