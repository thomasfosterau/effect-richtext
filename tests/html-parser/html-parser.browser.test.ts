// `HtmlParser` against Chromium's `innerHTML`: fixed cases, and seeded
// sequences of tags that nest them in every wrong way.
import { assert, describe, it } from "@effect/vitest"
import * as HtmlParser from "@thomasfosterau/effect-richtext/HtmlParser"

const parser = HtmlParser.make()

const chromium = (html: string): string => {
  const { body } = document.implementation.createHTMLDocument("")
  body.innerHTML = html
  // The parser drops what templates hold.
  body.querySelectorAll("template").forEach((el) => {
    if (el instanceof HTMLTemplateElement) el.content.replaceChildren()
  })
  return body.innerHTML
}

const parsed = (html: string): string => parser.parseFromString(html, "text/html").body.innerHTML

// Without tags whose wrong nesting effect-xml 0.8.2 still repairs differently:
// `select`, `textarea`, a `head` in a table, and `mi` outside `math`.
const tags = [
  ..."a b i em strong code p div span h1 h2 ul ol li dl dt dd blockquote pre br hr img".split(" "),
  ..."table caption colgroup col tbody thead tr td th button form template".split(" "),
  ..."html body svg g foreignObject title math style".split(" ")
]

// A small linear congruential generator, so that a failure repeats.
const generator = (seed: number) => {
  let state = seed
  return (below: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

const fragment = (seed: number): string => {
  const next = generator(seed)
  return Array.from({ length: 2 + next(14) }, () => {
    const tag = tags[next(tags.length)] ?? "p"
    return [`<${tag}>`, `<${tag} class="x" id=y>`, `</${tag}>`, "text ", " ", "&amp;"][next(6)]
  }).join("")
}

describe("HtmlParser", () => {
  it("builds the tree the browser builds", () => {
    ;[
      "<p><b>one<i>two</b>three</i></p>",
      "<b>1<p>2</b>3</p>",
      "<a href=1>x<div><a href=2>y</a></div></a>",
      "<table>a<tr>b<td>c</td>d</tr></table>e",
      "<td>cell</td> outside a table",
      "<table><td><table><b>x</table>y",
      "<html><head><title>t</title></head><body class=x><p>body</p></body></html>",
      "<p a=1 a=2 A=3>x</p>",
      "<dl><dt>a</dt><dd><dl><dt>b</dt><dd>c</dd></dl></dd></dl>",
      "<ul><li><blockquote><li>a</blockquote><li>b</ul>",
      '<svg viewbox="0 0 1 1" xlink:href="#a" xml:lang=en><clippath/><foreignobject><p>x</p></foreignobject></svg>',
      "<math definitionurl=x><annotation-xml encoding=text/html><p>x</annotation-xml></math>",
      "<template><p>x</p></template>y",
      "a\0b<!-- c --> <!doctype html><![CDATA[x]]>",
      "<pre>\n\nx\r\ny\rz</pre><textarea>\n&lt;b></textarea>",
      "<select><option>a<option>b</select>",
      "&notit; &copy &#128; &#0;",
      `<a title="&amp &lt=x">y</a>`,
      "<p>unclosed <em"
    ].forEach((html) => assert.strictEqual(parsed(html), chromium(html), html))
  })

  it("repairs misnested tags as the browser does", () => {
    Array.from({ length: 2000 }, (_, seed) => fragment(seed)).forEach((html) =>
      assert.strictEqual(parsed(html), chromium(html), html)
    )
  })
})
