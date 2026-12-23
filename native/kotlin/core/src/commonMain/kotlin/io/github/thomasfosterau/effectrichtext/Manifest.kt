package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull

/**
 * A document schema as effect-richtext describes it to native renderers
 * (format `effect-richtext/schema-manifest`, version 1): what each node and
 * mark type is, structurally and by role, so a renderer can draw types it
 * has never seen.
 */
@Serializable
public data class SchemaManifest(
    val format: String,
    val version: Int,
    val topNode: String,
    val nodes: List<NodeTypeManifest>,
    val marks: List<MarkTypeManifest>,
    val contentMachines: List<ContentMachine> = emptyList(),
    val roles: List<RoleManifest> = emptyList(),
) {
    private val nodesByName = nodes.associateBy { it.name }
    private val marksByName = marks.associateBy { it.name }
    private val rolesById = roles.associateBy { it.id }

    public fun node(name: String): NodeTypeManifest? = nodesByName[name]
    public fun mark(name: String): MarkTypeManifest? = marksByName[name]
    public fun role(id: String): RoleManifest? = rolesById[id]

    /** The content machine of a node type, if the manifest has one. */
    public fun contentMachine(type: NodeTypeManifest): ContentMachine? = contentMachines.getOrNull(type.content)

    public companion object {
        public const val FORMAT: String = "effect-richtext/schema-manifest"
        public const val VERSION: Int = 1
    }
}

/** What a node type is: text, an inline node, a textblock or another block. */
@Serializable
public enum class NodeKind {
    @SerialName("text") Text,
    @SerialName("inline") Inline,
    @SerialName("textblock") Textblock,
    @SerialName("block") Block,
}

@Serializable
public enum class Whitespace {
    @SerialName("normal") Normal,
    @SerialName("pre") Pre,
}

@Serializable
public data class NodeTypeManifest(
    val name: String,
    val kind: NodeKind,
    val groups: List<String> = emptyList(),
    val atom: Boolean = false,
    val leaf: Boolean = false,
    val code: Boolean = false,
    val whitespace: Whitespace = Whitespace.Normal,
    val isolating: Boolean = false,
    val defining: Boolean = false,
    val linebreakReplacement: Boolean = false,
    /** Index into [SchemaManifest.contentMachines]. */
    val content: Int = -1,
    /** The marks allowed in this node's content; null allows every mark. */
    val marks: List<String>? = null,
    val attrs: Map<String, AttributeManifest> = emptyMap(),
    val roles: List<RoleBinding> = emptyList(),
) {
    val isInline: Boolean get() = kind == NodeKind.Text || kind == NodeKind.Inline
    val isTextblock: Boolean get() = kind == NodeKind.Textblock
}

@Serializable
public data class MarkTypeManifest(
    val name: String,
    val rank: Int,
    val groups: List<String> = emptyList(),
    val inclusive: Boolean = true,
    val spanning: Boolean = true,
    val code: Boolean = false,
    val excludes: List<String> = emptyList(),
    val attrs: Map<String, AttributeManifest> = emptyMap(),
    val roles: List<RoleBinding> = emptyList(),
)

@Serializable
public data class AttributeManifest(
    /** The default value; null both when the default is `null` and when there is none (see [defaultValue]). */
    val default: JsonElement? = null,
    val required: Boolean = false,
    val jsonSchema: JsonElement = JsonNull,
) {
    /** The value an omitted attribute takes: a JSON `null` default reads back as null, so it is restored here. */
    val defaultValue: JsonElement? get() = default ?: if (required) null else JsonNull
}

/** How a type plays a role. */
@Serializable
public data class RoleBinding(
    val id: String,
    /** The spec names the role, rather than a role extending it. */
    val direct: Boolean,
    /** [Projection.Identity]: the attributes are the view. [Projection.Custom]: only TypeScript knows it. */
    val projection: Projection = Projection.Custom,
    val settable: Boolean = false,
)

@Serializable
public enum class Projection {
    @SerialName("identity") Identity,
    @SerialName("custom") Custom,
}

@Serializable
public data class RoleManifest(
    val id: String,
    val kind: String,
    val extends: List<String> = emptyList(),
    /** The JSON Schema of the role's view, as render JSON encodes it. */
    val view: JsonElement = JsonNull,
)
