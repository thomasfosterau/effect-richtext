package io.github.thomasfosterau.effectrichtext.compose

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.runComposeUiTest
import io.github.thomasfosterau.effectrichtext.CoreRoles
import io.github.thomasfosterau.effectrichtext.DocNode
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class RichTextTest {
    @Test
    fun drawsTheKitchenSink() = runComposeUiTest {
        setContent { RichText(Fixtures.render("kitchen-sink"), Fixtures.schema, selectable = false) }
        onNode(hasText("Effect Rich Text") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
            .assertIsDisplayed()
        onNodeWithText("Roles", substring = true).assertIsDisplayed()
        onNodeWithText("console.log(x)", substring = true).assertExists()
        // The sidenote plays no role and has no renderer, but still shows its content.
        onNodeWithText("A node with no role.").assertExists()
        onNodeWithContentDescription("Effect").assertExists()
    }

    @Test
    fun numbersAnOrderedListFromItsStart() = runComposeUiTest {
        setContent { RichText(Fixtures.render("lists"), Fixtures.schema, selectable = false) }
        onNodeWithText("3.").assertExists()
        onNodeWithText("4.").assertExists()
    }

    @Test
    fun drawsTables() = runComposeUiTest {
        setContent { RichText(Fixtures.render("tables"), Fixtures.schema, selectable = false) }
        onNodeWithText("spans two columns").assertExists()
        onNodeWithText("Native").assertExists()
    }

    @Test
    fun anAppRendererByRoleReplacesTheDefault() = runComposeUiTest {
        val renderers = RichTextRenderers.Default.with(
            blocks = mapOf(CoreRoles.BLOCKQUOTE to { node: DocNode -> Textblock(node.content.single(), style.body) }),
        )
        setContent { RichText(Fixtures.render("kitchen-sink"), Fixtures.schema, renderers = renderers, selectable = false) }
        onNodeWithText("A quote.").assertExists()
    }
}
