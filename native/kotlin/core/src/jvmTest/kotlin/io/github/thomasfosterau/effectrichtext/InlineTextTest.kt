package io.github.thomasfosterau.effectrichtext

import io.github.thomasfosterau.effectrichtext.Fixtures.first
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class InlineTextTest {
    private val schema = Fixtures.schema
    private val paragraph = schema.inlineText(Fixtures.kitchenSink.content.first { it.type == "paragraph" })

    private fun InlineSpan.text() = paragraph.text.substring(start, end)

    @Test
    fun marksCoverTheirRuns() {
        val marked = paragraph.spans.filterIsInstance<InlineSpan.Marked>().associate { it.mark.type to it.text() }
        assertEquals("strong", marked["strong"])
        assertEquals("highlight", marked["highlight"])
    }

    @Test
    fun anInlineNodePlayingLinkIsALink() {
        val links = paragraph.spans.filterIsInstance<InlineSpan.Link>()
        assertEquals(listOf("https://effect.website", "/notes/abc"), links.map { it.href })
        assertEquals("Roles", links.last().text())
    }

    @Test
    fun aHardBreakIsANewline() {
        assertTrue(paragraph.text.endsWith("Roles\nAfter a hard break."))
    }

    @Test
    fun anImageIsAnAtomStandingForItsAltText() {
        val last = Fixtures.kitchenSink.content.last { it.type == "paragraph" }
        val inline = schema.inlineText(last)
        assertEquals("Effect", inline.text)
        assertEquals(InlineAtom(0, 6, last.content.single(), CoreRoles.IMAGE), inline.atoms.single())
    }

    @Test
    fun storedJsonFallsBackWhereOnlyTypeScriptCanProject() {
        val stored = schema.inlineText(Fixtures.kitchenSinkStored.content.first { it.type == "paragraph" })
        // Both link projections are custom (Option to null), so only render JSON carries links.
        assertTrue("[note_link]" in stored.text)
        assertTrue(stored.spans.none { it is InlineSpan.Link })
    }

    @Test
    fun theFixtureRendersOnlyItsSafeLink() {
        val unsafe = schema.inlineText(Fixtures.render("unsafe-links").content.first())
        assertEquals(listOf("https://example.com"), unsafe.spans.filterIsInstance<InlineSpan.Link>().map { it.href })
        assertEquals("script mixed case file deep link safe", unsafe.text)
    }

    @Test
    fun aLinkOutsideThePolicyIsPlainText() {
        // Render JSON from another producer can still carry any href.
        val link = { href: String ->
            """{"type": "text", "text": "x", "marks": [{"type": "link", "attrs": {"href": "$href"}, "roles": {"link": {"href": "$href", "title": null}}}]}"""
        }
        val paragraph = parseDocument(
            """{"type": "paragraph", "content": [${listOf("javascript:x", "sms:1", "/notes/a").joinToString(",") { link(it) }}]}""",
        )
        val hrefs = { policy: UrlPolicy ->
            schema.inlineText(paragraph, policy).spans.filterIsInstance<InlineSpan.Link>().map { it.href }
        }
        assertEquals(listOf("/notes/a"), hrefs(UrlPolicy.Links))
        assertEquals(listOf("sms:1", "/notes/a"), hrefs(UrlPolicy.Links.with("sms")))
    }

    @Test
    fun urlPolicyReadsSchemesAsBrowsersDo() {
        listOf("https://example.com", "/relative#frag", "MAILTO:a@b.c", "no-colon").forEach {
            assertTrue(UrlPolicy.Links.admits(it), it)
        }
        listOf("javascript:alert(1)", " JaVa\tscript:alert(1)", "\u0001file:///etc/passwd", "ms-settings:", "myapp://x").forEach {
            assertFalse(UrlPolicy.Links.admits(it), it)
        }
    }
}
