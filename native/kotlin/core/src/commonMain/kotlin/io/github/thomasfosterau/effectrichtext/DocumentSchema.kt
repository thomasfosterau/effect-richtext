package io.github.thomasfosterau.effectrichtext

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * A manifest's answers about a document: which roles each node and mark
 * plays and their views, attribute defaults, and content validity.
 */
public class DocumentSchema(public val manifest: SchemaManifest) {
    /**
     * The roles a node plays, most specific first: the manifest's order
     * for known types, else the render JSON's.
     */
    public fun roles(node: DocNode): List<String> = rolesOf(manifest.node(node.type)?.roles, node.roles)

    public fun roles(mark: DocMark): List<String> = rolesOf(manifest.mark(mark.type)?.roles, mark.roles)

    public fun plays(node: DocNode, role: String): Boolean = role in roles(node)

    public fun plays(mark: DocMark, role: String): Boolean = role in roles(mark)

    /**
     * A node's view as `role`: the render JSON's, else its attributes when
     * the type plays the role by identity. Null when the type does not play
     * the role, or plays it by a projection only TypeScript can compute and
     * the JSON carries no views.
     */
    public fun view(node: DocNode, role: String): JsonObject? {
        node.roles[role]?.let { return it }
        val type = manifest.node(node.type) ?: return null
        return identityView(type.roles, role) { attrs(node) }
    }

    public fun view(mark: DocMark, role: String): JsonObject? {
        mark.roles[role]?.let { return it }
        val type = manifest.mark(mark.type) ?: return null
        return identityView(type.roles, role) { attrs(mark) }
    }

    /** A node's attributes with the manifest's defaults filled in. */
    public fun attrs(node: DocNode): JsonObject = withDefaults(manifest.node(node.type)?.attrs, node.attrs)

    public fun attrs(mark: DocMark): JsonObject = withDefaults(manifest.mark(mark.type)?.attrs, mark.attrs)

    public fun kind(node: DocNode): NodeKind? = manifest.node(node.type)?.kind

    /**
     * Whether a node's children match its content expression. True for a
     * node type the manifest does not describe.
     */
    public fun validContent(node: DocNode): Boolean {
        val type = manifest.node(node.type) ?: return true
        val machine = manifest.contentMachine(type) ?: return true
        return machine.matches(node.content.map { it.type })
    }

    private fun rolesOf(bindings: List<RoleBinding>?, views: Map<String, JsonObject>): List<String> =
        bindings?.map { it.id } ?: views.keys.toList()

    private inline fun identityView(bindings: List<RoleBinding>, role: String, attrs: () -> JsonObject): JsonObject? =
        bindings.firstOrNull { it.id == role && it.projection == Projection.Identity }?.let { attrs() }

    private fun withDefaults(defs: Map<String, AttributeManifest>?, attrs: JsonObject): JsonObject {
        if (defs.isNullOrEmpty()) return attrs
        val filled = LinkedHashMap<String, JsonElement>()
        defs.forEach { (name, def) -> (attrs[name] ?: def.defaultValue)?.let { filled[name] = it } }
        attrs.forEach { (name, value) -> if (name !in filled) filled[name] = value }
        return JsonObject(filled)
    }
}
