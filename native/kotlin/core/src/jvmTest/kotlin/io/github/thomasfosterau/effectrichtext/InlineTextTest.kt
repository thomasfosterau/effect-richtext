package io.github.thomasfosterau.effectrichtext

import io.github.thomasfosterau.effectrichtext.Fixtures.first
import kotlin.test.Test
import kotlin.test.assertEquals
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
}
