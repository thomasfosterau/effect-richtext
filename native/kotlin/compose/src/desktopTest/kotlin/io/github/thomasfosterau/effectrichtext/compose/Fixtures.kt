package io.github.thomasfosterau.effectrichtext.compose

import io.github.thomasfosterau.effectrichtext.DocNode
import io.github.thomasfosterau.effectrichtext.DocumentSchema
import io.github.thomasfosterau.effectrichtext.parseDocument
import io.github.thomasfosterau.effectrichtext.parseManifest

/** The shared golden files in native/fixtures. */
internal object Fixtures {
    private fun read(path: String): String =
        checkNotNull(Fixtures::class.java.getResource("/$path")) { "Missing fixture $path" }.readText()

    val schema: DocumentSchema by lazy { DocumentSchema(parseManifest(read("schemas/kitchen-sink.manifest.json"))) }

    /** A document's render JSON, from docs/. */
    fun render(name: String): DocNode = parseDocument(read("docs/$name.render.json"))

    /** The kitchen sink, lists and tables documents as one, for snapshots. */
    val all: DocNode by lazy {
        DocNode("doc", content = listOf("kitchen-sink", "lists", "tables").flatMap { render(it).content })
    }
}
