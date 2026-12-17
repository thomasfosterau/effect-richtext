using System.Linq;
using EffectRichText.Rendering;
using Xunit;

namespace EffectRichText.Tests;

public class LayoutTests
{
    static string Format(DocumentLayout layout, DocNode doc) => RenderTreeFormatter.Format(layout.Layout(doc));

    public static TheoryData<string> Documents => new(Fixtures.Documents);

    // Layouts/<name>.txt is the expected layout; when the fixtures change, update it from the failure.
    [Theory]
    [MemberData(nameof(Documents))]
    public void Lays_out_render_json_by_role(string name)
    {
        var actual = Format(new DocumentLayout(Fixtures.KitchenSink), Fixtures.RenderDoc(name));
        Assert.Equal(Fixtures.Layout(name).ReplaceLineEndings("\n"), actual);
    }

    [Fact]
    public void An_inline_node_that_plays_link_renders_as_a_link()
    {
        var blocks = new DocumentLayout(Fixtures.KitchenSink).Layout(Fixtures.RenderDoc("kitchen-sink"));
        var run = blocks.OfType<TextBlock>().SelectMany(b => b.Inlines).OfType<TextRun>().Single(r => r.Text == "Roles");
        Assert.Equal("/notes/abc", run.Style.Href);
    }

    [Fact]
    public void Stored_json_without_roles_falls_back_on_structure()
    {
        // Stored JSON carries no role views, so the heading is just a textblock.
        var blocks = new DocumentLayout(Fixtures.KitchenSink).Layout(Fixtures.Doc("kitchen-sink"));
        var first = Assert.IsType<TextBlock>(blocks[0]);
        Assert.Equal(TextBlockKind.Paragraph, first.Kind);
        Assert.Equal("Effect Rich Text", ((TextRun)first.Inlines.Single()).Text);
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
        var layout = new DocumentLayout(Fixtures.KitchenSink);
        layout.BlocksByName["heading"] = (n, p, c) => c.Emit(new CustomBlock(p, n));
        Assert.StartsWith("custom heading\n", Format(layout, Fixtures.RenderDoc("kitchen-sink")));
    }

    [Fact]
    public void A_role_rule_covers_every_type_that_plays_the_role()
    {
        var layout = new DocumentLayout(Fixtures.KitchenSink);
        layout.InlinesByRole["link"] = (n, s, _) => [new TextRun($"<{n.Roles.GetString("link", "href")}>", s)];
        Assert.Contains("</notes/abc>", Format(layout, Fixtures.RenderDoc("kitchen-sink")));
    }

    // Render JSON from another producer, or stored JSON, can still hold any href.
    static readonly DocNode UnsafeLinks = DocNode.Parse("""
        {"type": "doc", "content": [{"type": "paragraph", "roles": {"paragraph": {}}, "content": [
          {"type": "text", "text": "a", "marks": [{"type": "link", "attrs": {"href": " JaVa\tscript:x"}, "roles": {"link": {"href": " JaVa\tscript:x", "title": null}}}]},
          {"type": "text", "text": "b", "marks": [{"type": "link", "attrs": {"href": "sms:1"}, "roles": {"link": {"href": "sms:1", "title": null}}}]},
          {"type": "text", "text": "c", "marks": [{"type": "link", "attrs": {"href": "/notes/c"}, "roles": {"link": {"href": "/notes/c", "title": null}}}]}
        ]}]}
        """);

    [Fact]
    public void A_link_outside_the_policy_lays_out_as_plain_text()
    {
        Assert.Equal("p: ab[link /notes/c: c]\n", Format(new DocumentLayout(), UnsafeLinks));
        var widened = new DocumentLayout { LinkPolicy = UrlPolicy.Links.With("sms") };
        Assert.Equal("p: a[link sms:1: b][link /notes/c: c]\n", Format(widened, UnsafeLinks));
    }

    [Theory]
    [InlineData("https://example.com", true)]
    [InlineData("/relative#frag", true)]
    [InlineData("MAILTO:a@b.c", true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData(" JaVa\tscript:alert(1)", false)]
    [InlineData("\u0001file:///etc/passwd", false)]
    [InlineData("ms-settings:", false)]
    [InlineData("myapp://x", false)]
    public void UrlPolicy_reads_schemes_as_browsers_do(string url, bool admitted) =>
        Assert.Equal(admitted, UrlPolicy.Links.Admits(url));
}
