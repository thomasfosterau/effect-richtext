package io.github.thomasfosterau.effectrichtext

import java.io.File

/** The shared golden files in native/fixtures, generated from the TypeScript core. */
internal object Fixtures {
    private val root: File by lazy {
        File(checkNotNull(Fixtures::class.java.getResource("/schemas")) { "native/fixtures is not on the classpath" }.toURI())
            .parentFile
    }

    fun read(path: String): String = root.resolve(path).readText()

    val manifestNames: List<String> = listOf("kitchen-sink", "test-builder")

    val schema: DocumentSchema by lazy { DocumentSchema(parseManifest(read("schemas/kitchen-sink.manifest.json"))) }

    /** The names of the documents in docs/, each with a `.json` and a `.render.json`. */
    val docNames: List<String> by lazy {
        root.resolve("docs").listFiles { f -> f.name.endsWith(".render.json") }!!
            .map { it.name.removeSuffix(".render.json") }.sorted()
    }

    /** `docs/invalid/<name>.json`: the reason, and the document breaking it. */
    val invalidDocs: List<Pair<String, String>> by lazy {
        root.resolve("docs/invalid").listFiles { f -> f.name.endsWith(".json") }!!.sortedBy { it.name }.map {
            val json = RichTextJson.parseToJsonElement(it.readText()) as kotlinx.serialization.json.JsonObject
            json.getValue("reason").toString() to json.getValue("doc").toString()
        }
    }

    fun stored(name: String): DocNode = parseDocument(read("docs/$name.json"))
    fun render(name: String): DocNode = parseDocument(read("docs/$name.render.json"))

    val kitchenSink: DocNode by lazy { render("kitchen-sink") }
    val kitchenSinkStored: DocNode by lazy { stored("kitchen-sink") }

    fun DocNode.first(type: String): DocNode = checkNotNull(find(type)) { "No $type in the fixture" }

    private fun DocNode.find(type: String): DocNode? =
        if (this.type == type) this else content.firstNotNullOfOrNull { it.find(type) }
}
