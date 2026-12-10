using System.Linq;
using EffectRichText.Rendering;
using Xunit;

namespace EffectRichText.Tests;

public class LayoutTests
{
    static string Format(DocumentLayout layout, DocNode doc) => RenderTreeFormatter.Format(layout.Layout(doc));

    [Fact]
    public void Lays_out_render_json_by_role()
    {
        var actual = Format(new DocumentLayout(Fixtures.Manifest), Fixtures.RenderDoc);
        Assert.Equal(Fixtures.Read("doc.render.txt").ReplaceLineEndings("\n"), actual);
    }

    [Fact]
    public void An_inline_node_that_plays_link_renders_as_a_link()
    {
        var blocks = new DocumentLayout(Fixtures.Manifest).Layout(Fixtures.RenderDoc);
        var run = blocks.OfType<TextBlock>().SelectMany(b => b.Inlines).OfType<TextRun>().Single(r => r.Text == "Roles");
        Assert.Equal("/notes/abc", run.Style.Href);
    }

    [Fact]
    public void Stored_json_without_roles_falls_back_on_structure()
    {
        // Stored JSON carries no role views, so the heading is just a textblock.
        var blocks = new DocumentLayout(Fixtures.Manifest).Layout(Fixtures.Doc);
        var first = Assert.IsType<TextBlock>(blocks[0]);
        Assert.Equal(TextBlockKind.Paragraph, first.Kind);
        Assert.Equal("Effect Rich Text on iOS", ((TextRun)first.Inlines.Single()).Text);
    }

    [Fact]
    public void Structure_is_inferred_without_a_manifest()
    {
        var doc = DocNode.Parse("""{"type": "doc", "content": [{"type": "aside", "content": [{"type": "line", "content": [{"type": "text", "text": "hi"}]}]}]}""");
        Assert.Equal("p: hi\n", Format(new DocumentLayout(), doc));
    }

    [Fact]
    public void A_name_rule_wins_over_a_role_rule()
    {
        var layout = new DocumentLayout(Fixtures.Manifest);
        layout.BlocksByName["heading"] = (n, p, c) => c.Emit(new CustomBlock(p, n));
        Assert.StartsWith("custom heading\n", Format(layout, Fixtures.RenderDoc));
    }

    [Fact]
    public void A_role_rule_covers_every_type_that_plays_the_role()
    {
        var layout = new DocumentLayout(Fixtures.Manifest);
        layout.InlinesByRole["link"] = (n, s, _) => [new TextRun($"<{n.Roles.GetString("link", "href")}>", s)];
        Assert.Contains("</notes/abc>", Format(layout, Fixtures.RenderDoc));
    }
}
