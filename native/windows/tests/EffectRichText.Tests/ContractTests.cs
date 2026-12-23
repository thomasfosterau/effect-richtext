using System.Linq;
using System.Text.Json.Nodes;
using Xunit;

namespace EffectRichText.Tests;

// The checks native/README.md asks of every package.
public class ContractTests
{
    public static TheoryData<string> Manifests => new(Fixtures.Manifests);
    public static TheoryData<string> Documents => new(Fixtures.Documents);
    public static TheoryData<string> InvalidDocuments => new(Fixtures.InvalidDocuments);

    [Theory]
    [MemberData(nameof(Manifests))]
    public void Decodes_every_manifest(string file)
    {
        var manifest = SchemaManifest.Parse(Fixtures.Read($"schemas/{file}"));
        Assert.Contains(manifest.TopNode, manifest.Nodes.Keys);
    }

    [Theory]
    [MemberData(nameof(Documents))]
    public void Render_json_without_roles_is_the_stored_json(string name)
    {
        var render = JsonNode.Parse(Fixtures.Read($"docs/{name}.render.json"));
        var stored = JsonNode.Parse(Fixtures.Read($"docs/{name}.json"));
        Assert.True(JsonNode.DeepEquals(StripRoles(render), stored));
    }

    [Theory]
    [MemberData(nameof(Documents))]
    public void Accepts_every_document(string name)
    {
        Assert.Empty(DocumentValidator.Validate(Fixtures.KitchenSink, Fixtures.Doc(name)));
        Assert.Empty(DocumentValidator.Validate(Fixtures.KitchenSink, Fixtures.RenderDoc(name)));
    }

    [Theory]
    [MemberData(nameof(InvalidDocuments))]
    public void Rejects_every_invalid_document(string file)
    {
        var json = JsonNode.Parse(Fixtures.Read($"docs/invalid/{file}"))!.AsObject();
        var errors = DocumentValidator.Validate(Fixtures.KitchenSink, DocNode.FromJson(json["doc"]));
        Assert.True(errors.Count > 0, $"Accepted a document that breaks: {json["reason"]}");
    }

    static JsonNode? StripRoles(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o:
                o.Remove("roles");
                foreach (var (_, value) in o.ToList()) StripRoles(value);
                break;
            case JsonArray a:
                foreach (var item in a) StripRoles(item);
                break;
        }
        return node;
    }
}
