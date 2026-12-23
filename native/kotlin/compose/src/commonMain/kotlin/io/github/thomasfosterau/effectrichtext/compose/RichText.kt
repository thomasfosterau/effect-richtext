package io.github.thomasfosterau.effectrichtext.compose

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.LinkInteractionListener
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import io.github.thomasfosterau.effectrichtext.DocMark
import io.github.thomasfosterau.effectrichtext.DocNode
import io.github.thomasfosterau.effectrichtext.DocumentSchema
import io.github.thomasfosterau.effectrichtext.InlineSpan
import io.github.thomasfosterau.effectrichtext.NodeKind
import io.github.thomasfosterau.effectrichtext.UrlPolicy
import io.github.thomasfosterau.effectrichtext.Whitespace
import io.github.thomasfosterau.effectrichtext.inlineText

/**
 * Draws an effect-richtext document, read-only. Pass render JSON (with
 * role views) where you can: stored JSON renders too, but nodes that play
 * a role through a TypeScript projection fall back to their kind.
 *
 * @param onLinkClick called with a link's href; when null, links open with the platform's URI handler.
 * @param linkPolicy the href schemes that become links; a link outside it renders as plain text.
 * @param selectable whether the reader can select and copy text, across blocks.
 */
@Composable
public fun RichText(
    document: DocNode,
    schema: DocumentSchema,
    modifier: Modifier = Modifier,
    style: RichTextStyle = RichTextStyle(),
    renderers: RichTextRenderers = RichTextRenderers.Default,
    onLinkClick: ((href: String) -> Unit)? = null,
    linkPolicy: UrlPolicy = UrlPolicy.Links,
    selectable: Boolean = true,
) {
    val scope = remember(schema, style, renderers, onLinkClick, linkPolicy) {
        RichTextScope(schema, style, renderers, onLinkClick, linkPolicy)
    }
    val content = @Composable {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(style.blockSpacing)) { scope.Children(document) }
    }
    if (selectable) SelectionContainer { content() } else content()
}

/**
 * Adds a document's top-level blocks to a `LazyColumn`, one item each, so
 * long documents compose only what is on screen. Selection does not cross items.
 * Parameters as for [RichText].
 */
public fun LazyListScope.richTextItems(
    document: DocNode,
    schema: DocumentSchema,
    style: RichTextStyle = RichTextStyle(),
    renderers: RichTextRenderers = RichTextRenderers.Default,
    onLinkClick: ((href: String) -> Unit)? = null,
    linkPolicy: UrlPolicy = UrlPolicy.Links,
) {
    val scope = RichTextScope(schema, style, renderers, onLinkClick, linkPolicy)
    itemsIndexed(document.content, contentType = { _, node -> node.type }) { _, node -> scope.Block(node) }
}

/** What a renderer can use: the schema, the style, and the way to draw other nodes. */
@Stable
public class RichTextScope internal constructor(
    public val schema: DocumentSchema,
    public val style: RichTextStyle,
    public val renderers: RichTextRenderers,
    private val onLinkClick: ((String) -> Unit)?,
    /** The href schemes that become links. */
    public val linkPolicy: UrlPolicy = UrlPolicy.Links,
) {
    private val linkListener = onLinkClick?.let { handler ->
        LinkInteractionListener { link -> (link as? LinkAnnotation.Url)?.let { handler(it.url) } }
    }

    /** Draws any node: by type name, else by role, else by its kind. */
    @Composable
    public fun Block(node: DocNode) {
        val renderer = renderers.blocks[node.type] ?: schema.roles(node).firstNotNullOfOrNull { renderers.blocks[it] }
        if (renderer != null) return renderer(node)
        val type = schema.manifest.node(node.type)
        when {
            type?.kind == NodeKind.Textblock && type.whitespace == Whitespace.Pre -> CodeBlock(node)
            type?.kind == NodeKind.Textblock -> Textblock(node, style.body)
            // An unknown container: its children in order.
            else -> Column(verticalArrangement = Arrangement.spacedBy(style.blockSpacing)) { Children(node) }
        }
    }

    @Composable
    public fun Children(node: DocNode) {
        node.content.forEach { Block(it) }
    }

    /** Draws a textblock as one text, its inline content styled by mark. */
    @Composable
    public fun Textblock(node: DocNode, textStyle: TextStyle, modifier: Modifier = Modifier) {
        val headerCell = LocalHeaderCell.current
        val (text, atoms) = remember(node, this) { annotated(node) }
        BasicText(
            text,
            modifier,
            style = if (headerCell) textStyle.copy(fontWeight = FontWeight.SemiBold) else textStyle,
            inlineContent = atoms,
        )
    }

    /** The style a mark gives its text: by mark name, else by the first role with a styler. */
    public fun styleFor(mark: DocMark): SpanStyle? {
        renderers.marks[mark.type]?.let { return it(mark) }
        return schema.roles(mark).firstNotNullOfOrNull { role -> renderers.marks[role]?.invoke(this, mark) }
    }

    private fun annotated(node: DocNode): Pair<AnnotatedString, Map<String, InlineTextContent>> {
        val inline = schema.inlineText(node, linkPolicy)
        val atoms = mutableMapOf<String, InlineTextContent>()
        val text = buildAnnotatedString {
            append(inline.text)
            inline.spans.forEach { span ->
                when (span) {
                    is InlineSpan.Marked -> styleFor(span.mark)?.let { addStyle(it, span.start, span.end) }
                    is InlineSpan.Link ->
                        addLink(LinkAnnotation.Url(span.href, style.links, linkListener), span.start, span.end)
                }
            }
            inline.atoms.forEachIndexed { i, atom ->
                val id = "atom-$i"
                addStringAnnotation(INLINE_CONTENT_TAG, id, atom.start, atom.end)
                val (width, height) = style.atomSize
                atoms[id] = InlineTextContent(Placeholder(width, height, PlaceholderVerticalAlign.TextCenter)) {
                    renderers.atom(this@RichTextScope, atom)
                }
            }
        }
        return text to atoms
    }

    private companion object {
        // The annotation tag `appendInlineContent` uses; atoms keep their alt text, so they are added over it.
        const val INLINE_CONTENT_TAG = "androidx.compose.foundation.text.inlineContent"
    }
}
