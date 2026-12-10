package io.github.thomasfosterau.effectrichtext

/**
 * The ways a document breaks its schema, each with the path of child
 * indexes to the node at fault; empty when the document is valid. Checks
 * node and mark types, required and unknown attributes, content against
 * each node's content machine, the marks each parent allows, and that each
 * mark set is in rank order with no mark excluding another.
 */
public fun DocumentSchema.check(document: DocNode): List<String> {
    val problems = mutableListOf<String>()
    checkNode(document, emptyList(), problems)
    if (problems.isEmpty() && document.type != manifest.topNode) {
        problems += "/: the top node is ${document.type}, not ${manifest.topNode}"
    }
    return problems
}

public fun DocumentSchema.isValid(document: DocNode): Boolean = check(document).isEmpty()

private fun DocumentSchema.checkNode(node: DocNode, path: List<Int>, problems: MutableList<String>) {
    val at = path.joinToString("/", prefix = "/")
    val type = manifest.node(node.type) ?: return run { problems += "$at: unknown node type ${node.type}" }
    checkAttrs(type.attrs, node.attrs.keys, "node ${node.type}", at, problems)
    if (type.kind == NodeKind.Text && node.text.isNullOrEmpty()) problems += "$at: empty text node"
    if (!validContent(node)) {
        problems += "$at: ${node.type} cannot hold ${node.content.joinToString(" ") { it.type }.ifEmpty { "nothing" }}"
    }
    node.content.forEachIndexed { i, child ->
        val childAt = (path + i).joinToString("/", prefix = "/")
        child.marks.forEach { mark ->
            val markType = manifest.mark(mark.type)
            when {
                markType == null -> problems += "$childAt: unknown mark type ${mark.type}"
                type.marks != null && mark.type !in type.marks -> problems += "$childAt: ${node.type} allows no ${mark.type} mark"
                else -> checkAttrs(markType.attrs, mark.attrs.keys, "mark ${mark.type}", childAt, problems)
            }
        }
        if (!validMarkSet(child.marks)) problems += "$childAt: invalid mark set ${child.marks.joinToString { it.type }}"
        checkNode(child, path + i, problems)
    }
}

private fun checkAttrs(
    defs: Map<String, AttributeManifest>,
    present: Set<String>,
    what: String,
    at: String,
    problems: MutableList<String>,
) {
    defs.forEach { (name, def) -> if (def.required && name !in present) problems += "$at: $what needs attribute $name" }
    (present - defs.keys).forEach { problems += "$at: $what has no attribute $it" }
}

// Marks in rank order, none excluding another (unknown marks are reported elsewhere).
private fun DocumentSchema.validMarkSet(marks: List<DocMark>): Boolean =
    marks.zipWithNext().all { (a, b) ->
        val prev = manifest.mark(a.type) ?: return@all true
        val next = manifest.mark(b.type) ?: return@all true
        prev.rank < next.rank && b.type !in prev.excludes && a.type !in next.excludes
    }
