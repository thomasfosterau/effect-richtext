package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject

/**
 * A node of a document's JSON: effect-richtext's `NodeJSON`, plus the
 * optional `roles` that render JSON adds (each role id mapped to its view,
 * computed in TypeScript). Stored JSON, without `roles`, parses too.
 */
@Serializable
public data class DocNode(
    val type: String,
    val attrs: JsonObject = EmptyObject,
    val content: List<DocNode> = emptyList(),
    val text: String? = null,
    val marks: List<DocMark> = emptyList(),
    val roles: Map<String, JsonObject> = emptyMap(),
) {
    val isText: Boolean get() = type == "text"

    /** The text this node holds, its descendants' joined. */
    public fun textContent(): String = text ?: content.joinToString("") { it.textContent() }
}

@Serializable
public data class DocMark(
    val type: String,
    val attrs: JsonObject = EmptyObject,
    val roles: Map<String, JsonObject> = emptyMap(),
)

internal val EmptyObject = JsonObject(emptyMap())

/** The JSON reader for manifests and documents: unknown keys are ignored, so newer exports still load. */
public val RichTextJson: Json = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

public fun parseManifest(json: String): SchemaManifest {
    val manifest = RichTextJson.decodeFromString(SchemaManifest.serializer(), json)
    require(manifest.format == SchemaManifest.FORMAT) { "Not a schema manifest: ${manifest.format}" }
    require(manifest.version == SchemaManifest.VERSION) {
        "Unsupported schema manifest version ${manifest.version}; this reader supports ${SchemaManifest.VERSION}"
    }
    return manifest
}

public fun parseDocument(json: String): DocNode = RichTextJson.decodeFromString(DocNode.serializer(), json)
