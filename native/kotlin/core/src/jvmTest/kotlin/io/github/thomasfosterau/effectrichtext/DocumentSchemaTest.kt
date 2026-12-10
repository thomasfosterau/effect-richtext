package io.github.thomasfosterau.effectrichtext

import io.github.thomasfosterau.effectrichtext.Fixtures.first
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DocumentSchemaTest {
    private val schema = Fixtures.schema

    @Test
    fun rejectsAnotherManifestVersion() {
        val json = """{"format":"effect-richtext/schema-manifest","version":2,"topNode":"doc","nodes":[],"marks":[]}"""
        assertFailsWith<IllegalArgumentException> { parseManifest(json) }
    }

    @Test
    fun listsRolesMostSpecificFirst() {
        val noteLink = Fixtures.render.first("note_link")
        assertEquals(listOf("website/note-link", "link"), schema.roles(noteLink))
    }

    @Test
    fun readsViewsComputedInTypeScript() {
        val noteLink = Fixtures.render.first("note_link")
        assertEquals("/notes/abc", schema.view(noteLink, CoreRoles.LINK)?.string("href"))
    }

    @Test
    fun projectsIdentityViewsFromStoredJson() {
        val heading = Fixtures.stored.first("heading")
        assertEquals(1, schema.view(heading, CoreRoles.HEADING)?.int("level"))
        // A custom projection needs TypeScript: stored JSON has no link view for a note link.
        assertNull(schema.view(Fixtures.stored.first("note_link"), CoreRoles.LINK))
    }

    @Test
    fun fillsAttributeDefaults() {
        val image = DocNode("image", attrs = kotlinx.serialization.json.JsonObject(mapOf("src" to JsonPrimitive("a.png"))))
        val attrs = schema.attrs(image)
        assertEquals(JsonNull, attrs["alt"])
        assertEquals(JsonPrimitive("a.png"), attrs["src"])
    }

    @Test
    fun checksContentAgainstTheContentMachine() {
        assertTrue(schema.validContent(Fixtures.stored))
        val nested = DocNode("paragraph", content = listOf(DocNode("paragraph")))
        assertFalse(schema.validContent(nested))
        assertFalse(schema.validContent(DocNode("doc")))
    }
}
