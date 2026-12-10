package io.github.thomasfosterau.effectrichtext

internal object Fixtures {
    private fun read(name: String): String =
        checkNotNull(Fixtures::class.java.getResource("/$name")) { "Missing fixture $name" }.readText()

    val manifest: SchemaManifest by lazy { parseManifest(read("manifest.json")) }
    val schema: DocumentSchema by lazy { DocumentSchema(manifest) }

    /** The document as stored: no role views. */
    val stored: DocNode by lazy { parseDocument(read("doc.json")) }

    /** The same document as render JSON: role views computed in TypeScript. */
    val render: DocNode by lazy { parseDocument(read("doc.render.json")) }

    fun DocNode.first(type: String): DocNode =
        checkNotNull(find(type)) { "No $type in the fixture" }

    private fun DocNode.find(type: String): DocNode? =
        if (this.type == type) this else content.firstNotNullOfOrNull { it.find(type) }
}
