package io.github.thomasfosterau.effectrichtext.compose

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/**
 * How a document looks. It has no Material dependency: map your theme's
 * typography and colours onto it, for example
 * `RichTextStyle(body = MaterialTheme.typography.bodyLarge, …)`.
 */
@Immutable
public data class RichTextStyle(
    val body: TextStyle = TextStyle(fontSize = 16.sp, lineHeight = 24.sp, color = Color(0xFF1C1B1F)),
    /** Heading styles by level, from 1. Levels past the end use the last. */
    val headings: List<TextStyle> = listOf(28.sp, 24.sp, 20.sp, 18.sp, 16.sp, 14.sp).map {
        body.copy(fontSize = it, lineHeight = it * 1.3f, fontWeight = FontWeight.SemiBold)
    },
    val codeBlock: TextStyle = body.copy(fontFamily = FontFamily.Monospace, fontSize = 14.sp, lineHeight = 20.sp),
    val codeBlockBackground: Color = Color(0x0F000000),
    val inlineCode: SpanStyle = SpanStyle(fontFamily = FontFamily.Monospace, background = Color(0x14000000)),
    val links: TextLinkStyles = TextLinkStyles(
        style = SpanStyle(color = Color(0xFF1A5FD0), textDecoration = TextDecoration.Underline),
    ),
    val rule: Color = Color(0x33000000),
    val blockSpacing: Dp = 12.dp,
    val listItemSpacing: Dp = 4.dp,
    val listIndent: Dp = 24.dp,
    val quoteIndent: Dp = 12.dp,
    /** The size of an inline atom (an image) in the text. */
    val atomSize: Pair<TextUnit, TextUnit> = 6.em to 4.em,
) {
    public fun heading(level: Int): TextStyle = headings[(level - 1).coerceIn(0, headings.lastIndex)]
}
