package io.github.thomasfosterau.effectrichtext.compose

import io.github.thomasfosterau.effectrichtext.DocNode
import io.github.thomasfosterau.effectrichtext.DocumentSchema
import io.github.thomasfosterau.effectrichtext.parseDocument
import io.github.thomasfosterau.effectrichtext.parseManifest

internal object Fixtures {
    private fun read(name: String): String =
        checkNotNull(Fixtures::class.java.getResource("/$name")) { "Missing fixture $name" }.readText()

    val schema: DocumentSchema by lazy { DocumentSchema(parseManifest(read("manifest.json"))) }
    val render: DocNode by lazy { parseDocument(read("doc.render.json")) }
}
