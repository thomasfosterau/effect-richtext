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
    fun drawsTheFixtureDocument() = runComposeUiTest {
        setContent { RichText(Fixtures.render, Fixtures.schema, selectable = false) }
        onNode(hasText("Effect Rich Text on iOS") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
            .assertIsDisplayed()
        onNodeWithText("Roles", substring = true).assertIsDisplayed()
        onNodeWithText("console.log(x)", substring = true).assertExists()
        onNodeWithText("3.").assertExists()
        onNodeWithText("Native").assertExists()
        // A node with no role and no renderer still shows its content.
        onNodeWithText("A node with no role.").assertExists()
        onNodeWithContentDescription("Effect").assertExists()
    }

    @Test
    fun anAppRendererByRoleReplacesTheDefault() = runComposeUiTest {
        val renderers = RichTextRenderers.Default.with(
            blocks = mapOf(CoreRoles.BLOCKQUOTE to { node: DocNode -> Textblock(node.content.single(), style.body) }),
        )
        setContent { RichText(Fixtures.render, Fixtures.schema, renderers = renderers, selectable = false) }
        onNodeWithText("A quote.").assertExists()
    }
}
