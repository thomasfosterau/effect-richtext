package io.github.thomasfosterau.effectrichtext

/**
 * A textblock's inline content flattened to one string with ranges over
 * it, free of UI types: Compose maps it to an `AnnotatedString`, other
 * toolkits to their own.
 */
public data class InlineText(
    val text: String,
    val spans: List<InlineSpan>,
    val atoms: List<InlineAtom>,
)

public sealed interface InlineSpan {
    public val start: Int
    public val end: Int

    /** A run carrying a mark: styled by its name or its roles. */
    public data class Marked(override val start: Int, override val end: Int, val mark: DocMark) : InlineSpan

    /** A run that links somewhere: a mark or an inline node playing `link`. */
    public data class Link(override val start: Int, override val end: Int, val href: String, val title: String?) :
        InlineSpan
}

/**
 * An inline node the UI draws itself, such as an image. It stands at
 * `[start, end)` in the text, where its alternative text is.
 */
public data class InlineAtom(val start: Int, val end: Int, val node: DocNode, val role: String)

/** The core role ids the renderers know. */
public object CoreRoles {
    public const val PARAGRAPH: String = "paragraph"
    public const val HEADING: String = "heading"
    public const val BLOCKQUOTE: String = "blockquote"
    public const val CODE_BLOCK: String = "code_block"
    public const val HORIZONTAL_RULE: String = "horizontal_rule"
    public const val IMAGE: String = "image"
    public const val HARD_BREAK: String = "hard_break"
    public const val LINK: String = "link"
    public const val MENTION: String = "mention"
    public const val STRONG: String = "strong"
    public const val EMPHASIS: String = "emphasis"
    public const val CODE: String = "code"
    public const val TABLE: String = "table"
    public const val TABLE_ROW: String = "table_row"
    public const val TABLE_CELL: String = "table_cell"
    public const val TABLE_HEADER: String = "table_header"
}

/**
 * Flattens a textblock's children. Inline nodes are drawn by role: a hard
 * break is a newline, a mention `@label`, a node playing `link` its title,
 * an image an [InlineAtom]; an unknown inline node shows its text, or its
 * type name in brackets. A link whose href [linkPolicy] doesn't admit gets
 * no [InlineSpan.Link], so it renders as plain text.
 */
public fun DocumentSchema.inlineText(textblock: DocNode, linkPolicy: UrlPolicy = UrlPolicy.Links): InlineText {
    val out = StringBuilder()
    val spans = mutableListOf<InlineSpan>()
    val atoms = mutableListOf<InlineAtom>()
    textblock.content.forEach { child ->
        val start = out.length
        val linkMark = child.marks.firstOrNull { plays(it, CoreRoles.LINK) }
        val link = linkMark?.let { view(it, CoreRoles.LINK) } ?: view(child, CoreRoles.LINK)
        when {
            child.isText -> {
                out.append(child.text.orEmpty())
                child.marks.forEach { if (it !== linkMark) spans += InlineSpan.Marked(start, out.length, it) }
            }
            plays(child, CoreRoles.HARD_BREAK) -> out.append('\n')
            plays(child, CoreRoles.IMAGE) -> {
                out.append(view(child, CoreRoles.IMAGE)?.string("alt") ?: "image")
                atoms += InlineAtom(start, out.length, child, CoreRoles.IMAGE)
            }
            plays(child, CoreRoles.MENTION) -> out.append('@').append(view(child, CoreRoles.MENTION)?.string("label").orEmpty())
            link != null -> out.append(link.string("title") ?: link.string("href").orEmpty())
            else -> out.append(child.textContent().ifEmpty { "[${child.type}]" })
        }
        val href = link?.string("href")?.takeIf(linkPolicy::admits)
        if (href != null && out.length > start) spans += InlineSpan.Link(start, out.length, href, link.string("title"))
    }
    return InlineText(out.toString(), spans, atoms)
}
