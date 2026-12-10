using System.Linq;
using Xunit;

namespace EffectRichText.Tests;

public class ValidatorTests
{
    static string[] Check(string json) =>
        DocumentValidator.Validate(Fixtures.Manifest, DocNode.Parse(json)).Select(v => v.ToString()).ToArray();

    static string Doc(string blocks) => $$"""{"type": "doc", "content": [{{blocks}}]}""";

    [Fact]
    public void Accepts_the_fixture_document_and_its_render_json()
    {
        Assert.Empty(DocumentValidator.Validate(Fixtures.Manifest, Fixtures.Doc));
        Assert.Empty(DocumentValidator.Validate(Fixtures.Manifest, Fixtures.RenderDoc));
    }

    [Fact]
    public void Rejects_content_its_expression_does_not_allow()
    {
        Assert.Equal(["/: doc cannot hold []."], Check("""{"type": "doc", "content": []}"""));
        Assert.Equal(
            ["/0: paragraph cannot hold [paragraph]."],
            Check(Doc("""{"type": "paragraph", "content": [{"type": "paragraph"}]}""")));
    }

    [Fact]
    public void Rejects_unknown_types()
    {
        Assert.Equal(["/: doc cannot hold [poem].", "/0: Unknown node type poem."], Check(Doc("""{"type": "poem"}""")));
        Assert.Contains(
            "/0/0: Unknown mark type sparkle.",
            Check(Doc("""{"type": "paragraph", "content": [{"type": "text", "text": "x", "marks": [{"type": "sparkle"}]}]}""")));
    }

    [Fact]
    public void Rejects_marks_out_of_schema_order_and_marks_the_parent_disallows()
    {
        Assert.Equal(
            ["/0/0: The marks [strong, em] are not in schema order, or one excludes another."],
            Check(Doc("""{"type": "paragraph", "content": [{"type": "text", "text": "x", "marks": [{"type": "strong"}, {"type": "em"}]}]}""")));
        Assert.Equal(
            ["/0/0: code_block does not allow mark em in its content."],
            Check(Doc("""{"type": "code_block", "content": [{"type": "text", "text": "x", "marks": [{"type": "em"}]}]}""")));
    }

    [Fact]
    public void Rejects_missing_required_attributes_and_empty_text()
    {
        Assert.Equal(
            ["/0/0: image needs attribute src."],
            Check(Doc("""{"type": "paragraph", "content": [{"type": "image"}]}""")));
        Assert.Equal(
            ["/0/0: A text node has no text."],
            Check(Doc("""{"type": "paragraph", "content": [{"type": "text", "text": ""}]}""")));
    }
}
