package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The checks native/README.md asks of every native package, against the shared fixtures. */
class FixturesTest {
    @Test
    fun decodesEveryManifest() {
        Fixtures.manifestNames.forEach { name ->
            val manifest = parseManifest(Fixtures.read("schemas/$name.manifest.json"))
            assertTrue(manifest.nodes.isNotEmpty(), name)
            manifest.nodes.forEach { assertTrue(manifest.contentMachine(it) != null, "$name: ${it.name}'s content machine") }
        }
    }

    @Test
    fun renderJsonIsStoredJsonPlusRoles() {
        Fixtures.docNames.forEach { name ->
            val render = RichTextJson.parseToJsonElement(Fixtures.read("docs/$name.render.json"))
            val stored = RichTextJson.parseToJsonElement(Fixtures.read("docs/$name.json"))
            assertEquals(stored, render.withoutRoles(), name)
            // The model keeps everything but the roles, too.
            val roundTrip = RichTextJson.encodeToJsonElement(DocNode.serializer(), Fixtures.render(name).withoutRoles())
            assertEquals(stored, roundTrip, "$name, through DocNode")
        }
    }

    @Test
    fun acceptsEveryDocument() {
        Fixtures.docNames.forEach { name ->
            assertEquals(emptyList(), Fixtures.schema.check(Fixtures.stored(name)), name)
            assertEquals(emptyList(), Fixtures.schema.check(Fixtures.render(name)), "$name as render JSON")
        }
    }

    @Test
    fun rejectsEveryInvalidDocument() {
        assertTrue(Fixtures.invalidDocs.isNotEmpty())
        Fixtures.invalidDocs.forEach { (reason, doc) ->
            assertTrue(Fixtures.schema.check(parseDocument(doc)).isNotEmpty(), "accepted, but $reason")
        }
    }

    private fun JsonElement.withoutRoles(): JsonElement = when (this) {
        is JsonObject -> JsonObject(filterKeys { it != "roles" }.mapValues { it.value.withoutRoles() })
        is JsonArray -> JsonArray(map { it.withoutRoles() })
        else -> this
    }

    private fun DocNode.withoutRoles(): DocNode =
        copy(roles = emptyMap(), content = content.map { it.withoutRoles() }, marks = marks.map { it.copy(roles = emptyMap()) })
}
