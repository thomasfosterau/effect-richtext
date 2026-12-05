// `Html.makeDocument()`'s parser, serializer and selectors against Chromium's.
import { assert, describe, it } from "@effect/vitest"
import * as Html from "@thomasfosterau/effect-richtext/Html"

const standalone = Html.makeDocument()

const both = (html: string): [HTMLElement, HTMLElement] => {
  const browser = document.createElement("div")
  browser.innerHTML = html
  const mine = standalone.createElement("div")
  mine.innerHTML = html
  return [mine, browser]
}

describe("makeDocument", () => {
  it("builds the DOM the browser builds", () => {
    const cases = [
      "<p>plain <em>text</em> &amp; more</p>",
      "<h1>T<p>one<p>two<ul><li>a<li>b</ul><ol><li><p>c</ol><blockquote>q</blockquote>",
      "<p>a<div>b</div>",
      "<p>a</p></p>",
      "<table><tr><td>a<td>b<tr><th>c</table>",
      "<table><thead><tr><th>h</thead><tbody><tr><td>a</td></tr></tbody></table>",
      "<dl><dt>a<dd>b<dt>c</dl>",
      "<p>x<br/>y</br>z",
      "<h1>a<h2>b</h2>",
      '<svg viewbox="0 0 1 1"><clippath><rect/></clippath><foreignobject><p>x</p></foreignobject></svg><p>y',
      '<svg><use xlink:href="#a"/></svg>',
      "<math><mi>x</mi></math>",
      `<img src=a.png alt='single' title="double" data-x>`,
      "<textarea>\n&lt;b&gt;</textarea><title>&amp;</title>",
      "<pre>\n\nx</pre>",
      "<a href=1>one<a href=2>two</a>",
      "a < b <> c </> d",
      "<p>&copy &copy; &#169; &#x1F600; &notit; &amp</p>",
      '<a title="&amp &lt; &copy;">x</a>',
      "<p>a<!-- c --> b <script>if (a < b) '<p>'</script><style>p > a {}</style></p>",
      "<p>x\r\ny\rz</p>",
      '<p STYLE="color: red" Class=A>x</P>',
      "<select><option>a<option>b<optgroup><option>c</select>",
      "<p>a\u00a0b</p>",
      '<span title="<>&\u00a0&quot;">x</span>'
    ]
    cases.forEach((html) => {
      const [mine, browser] = both(html)
      assert.strictEqual(mine.innerHTML, browser.innerHTML, html)
    })
  })

  it("matches CSS selectors as the browser does", () => {
    const [mine, browser] = both(
      '<ul class="list a"><li id="one" data-k="v-1">1</li><li lang="en-AU">2</li><li><span>3</span></li></ul><p>x</p>'
    )
    const selectors = [
      "li",
      "ul > li",
      "div li span",
      "#one",
      ".list.a li",
      "li[data-k]",
      "li[data-k=v-1]",
      'li[data-k^="v"]',
      "li[data-k$='1']",
      "li[data-k*='-']",
      "[lang|=en]",
      "[class~=a]",
      "[DATA-K=V-1 i]",
      "li:first-child",
      "li:last-child",
      "li:not(#one, [lang])",
      "li + li",
      "li ~ li > span",
      "ul ~ p",
      "span:only-child",
      "p:empty",
      "*",
      "p, span"
    ]
    selectors.forEach((selector) => {
      const ours = Array.from(mine.querySelectorAll(selector), (el) => el.outerHTML)
      const theirs = Array.from(browser.querySelectorAll(selector), (el) => el.outerHTML)
      assert.deepStrictEqual(ours, theirs, selector)
    })
  })
})
