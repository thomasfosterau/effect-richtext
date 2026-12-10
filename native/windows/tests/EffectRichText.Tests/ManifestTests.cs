using System.Linq;
using Xunit;

namespace EffectRichText.Tests;

public class ManifestTests
{
    [Fact]
    public void Reads_node_and_mark_types_in_schema_order()
    {
        var m = Fixtures.Manifest;
        Assert.Equal("doc", m.TopNode);
        Assert.Equal("doc", m.Nodes.Keys.First());
        Assert.Equal(NodeKind.Textblock, m.Nodes["heading"].Kind);
        Assert.Equal(NodeKind.Text, m.Nodes["text"].Kind);
        Assert.True(m.Nodes["code_block"].PreserveWhitespace);
        Assert.Equal(["link", "em", "strong", "code", "highlight"], m.Marks.Keys);
        Assert.False(m.Marks["link"].Inclusive);
    }

    [Fact]
    public void Reads_roles_including_those_reached_through_extends()
    {
        var noteLink = Fixtures.Manifest.Nodes["note_link"];
        Assert.True(noteLink.Plays("website/note-link"));
        Assert.True(noteLink.Plays("link"));
        Assert.True(noteLink.Roles.Single(r => r.Id == "website/note-link").Direct);
        Assert.False(noteLink.Roles.Single(r => r.Id == "link").Direct);
        Assert.Equal(["link"], Fixtures.Manifest.Roles["website/note-link"].Extends);
    }

    [Fact]
    public void Content_machines_match_content_expressions()
    {
        var doc = Fixtures.Manifest.Nodes["doc"].Content; // block+
        Assert.False(doc.Matches([]));
        Assert.True(doc.Matches(["paragraph", "heading"]));
        Assert.False(doc.Matches(["text"]));
        var item = Fixtures.Manifest.Nodes["list_item"].Content; // paragraph block*
        Assert.True(item.Matches(["paragraph", "bullet_list"]));
        Assert.False(item.Matches(["bullet_list"]));
    }

    [Fact]
    public void Reads_attribute_defaults_and_requirements()
    {
        var image = Fixtures.Manifest.Nodes["image"].Attrs;
        Assert.True(image["src"].Required);
        Assert.False(image["alt"].Required);
        Assert.Equal(1, (int?)Fixtures.Manifest.Nodes["ordered_list"].Attrs["order"].Default);
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("{\"format\": \"something-else\", \"version\": 1}")]
    [InlineData("{\"format\": \"effect-richtext/schema-manifest\", \"version\": 2}")]
    [InlineData("not json")]
    public void Rejects_what_is_not_a_version_1_manifest(string json) =>
        Assert.Throws<ManifestFormatException>(() => SchemaManifest.Parse(json));
}
