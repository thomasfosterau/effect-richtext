package io.github.thomasfosterau.effectrichtext.compose

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import io.github.thomasfosterau.effectrichtext.CoreRoles
import io.github.thomasfosterau.effectrichtext.DocMark
import io.github.thomasfosterau.effectrichtext.DocNode
import io.github.thomasfosterau.effectrichtext.InlineAtom
import io.github.thomasfosterau.effectrichtext.int
import io.github.thomasfosterau.effectrichtext.string

/** Draws a block node. `this` gives the document's schema, style and the other renderers. */
public typealias BlockRenderer = @Composable RichTextScope.(node: DocNode) -> Unit

/** Styles a run of text carrying a mark; null leaves it unstyled. */
public typealias MarkStyler = RichTextScope.(mark: DocMark) -> SpanStyle?

/** Draws an inline atom, such as an image, in the space the text leaves for it. */
public typealias AtomRenderer = @Composable RichTextScope.(atom: InlineAtom) -> Unit

/**
 * The renderers a document is drawn with, keyed by node or mark type name
 * or by role id. A node is drawn by the renderer for its type name, else
 * for the first role it plays that has one, else by its kind in the manifest.
 */
@Immutable
public data class RichTextRenderers(
    val blocks: Map<String, BlockRenderer> = DefaultBlocks,
    val marks: Map<String, MarkStyler> = DefaultMarks,
    val atom: AtomRenderer = DefaultAtom,
) {
    /** These renderers with `blocks` and `marks` added, replacing any with the same key. */
    public fun with(
        blocks: Map<String, BlockRenderer> = emptyMap(),
        marks: Map<String, MarkStyler> = emptyMap(),
        atom: AtomRenderer? = null,
    ): RichTextRenderers = RichTextRenderers(this.blocks + blocks, this.marks + marks, atom ?: this.atom)

    public companion object {
        public val Default: RichTextRenderers = RichTextRenderers()
    }
}

private val LocalListMarker = compositionLocalOf<String?> { null }

private val DefaultMarks: Map<String, MarkStyler> = mapOf(
    CoreRoles.STRONG to { SpanStyle(fontWeight = FontWeight.Bold) },
    CoreRoles.EMPHASIS to { SpanStyle(fontStyle = FontStyle.Italic) },
    CoreRoles.CODE to { style.inlineCode },
)

private val DefaultAtom: AtomRenderer = { atom ->
    // A neutral box: apps draw images with their own loader (Coil, …) through `RichTextRenderers.with(atom = …)`.
    val alt = schema.view(atom.node, CoreRoles.IMAGE)?.string("alt") ?: atom.node.type
    Box(
        Modifier.fillMaxSize().background(style.codeBlockBackground, RoundedCornerShape(4.dp))
            .semantics { contentDescription = alt },
    )
}

// Lists play no roles yet, so their renderers are keyed by SchemaList's type names, which a role id would match too.
private val DefaultBlocks: Map<String, BlockRenderer> = mapOf(
    CoreRoles.PARAGRAPH to { node -> Textblock(node, style.body) },
    CoreRoles.HEADING to { node ->
        val level = schema.view(node, CoreRoles.HEADING)?.int("level") ?: 1
        Textblock(node, style.heading(level), Modifier.semantics { heading() })
    },
    CoreRoles.CODE_BLOCK to { node -> CodeBlock(node) },
    CoreRoles.BLOCKQUOTE to { node ->
        Row(Modifier.height(IntrinsicSize.Min)) {
            Box(Modifier.width(3.dp).fillMaxHeight().background(style.rule))
            Column(Modifier.padding(start = style.quoteIndent), verticalArrangement = Arrangement.spacedBy(style.blockSpacing)) {
                Children(node)
            }
        }
    },
    CoreRoles.HORIZONTAL_RULE to { _ ->
        Box(Modifier.fillMaxWidth().padding(vertical = 8.dp).height(1.dp).background(style.rule))
    },
    "bullet_list" to { node -> ListBlock(node) { "•" } },
    "ordered_list" to { node ->
        val start = schema.view(node, "ordered_list")?.int("start") ?: schema.attrs(node).int("order") ?: 1
        ListBlock(node) { "${start + it}." }
    },
    "list_item" to { node ->
        Row {
            BasicText(LocalListMarker.current ?: "•", Modifier.widthIn(min = style.listIndent), style = style.body)
            Column(verticalArrangement = Arrangement.spacedBy(style.listItemSpacing)) {
                CompositionLocalProvider(LocalListMarker provides null) { Children(node) }
            }
        }
    },
    CoreRoles.TABLE to { node -> Table(node) },
)

@Composable
private fun RichTextScope.ListBlock(node: DocNode, marker: (Int) -> String) {
    Column(verticalArrangement = Arrangement.spacedBy(style.listItemSpacing)) {
        node.content.forEachIndexed { i, item ->
            CompositionLocalProvider(LocalListMarker provides marker(i)) { Block(item) }
        }
    }
}

@Composable
internal fun RichTextScope.CodeBlock(node: DocNode) {
    Box(Modifier.fillMaxWidth().background(style.codeBlockBackground, RoundedCornerShape(6.dp))) {
        // Code keeps its whitespace and line breaks: it scrolls sideways rather than wrapping.
        BasicText(
            node.textContent(),
            Modifier.horizontalScroll(rememberScrollState()).padding(12.dp),
            style = style.codeBlock,
            softWrap = false,
        )
    }
}

@Composable
private fun RichTextScope.Table(node: DocNode) {
    val border = Modifier.border(1.dp, style.rule)
    Column(border) {
        node.content.forEach { row ->
            Row(Modifier.height(IntrinsicSize.Min)) {
                row.content.forEach { cell ->
                    val header = schema.plays(cell, CoreRoles.TABLE_HEADER)
                    val view = schema.view(cell, if (header) CoreRoles.TABLE_HEADER else CoreRoles.TABLE_CELL)
                    val span = (view?.int("colspan") ?: 1).coerceAtLeast(1)
                    Column(
                        border.weight(span.toFloat()).fillMaxHeight()
                            .background(if (header) style.codeBlockBackground else style.codeBlockBackground.copy(alpha = 0f))
                            .padding(8.dp),
                        horizontalAlignment = Alignment.Start,
                    ) {
                        if (header) {
                            CompositionLocalProvider(LocalHeaderCell provides true) { Children(cell) }
                        } else {
                            Children(cell)
                        }
                    }
                }
            }
        }
    }
}

internal val LocalHeaderCell = compositionLocalOf { false }
