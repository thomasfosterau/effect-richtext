using System.Collections.Generic;
using System.Linq;

namespace EffectRichText;

/// <summary>A place where a document breaks its schema.</summary>
/// <param name="Path">Child indices from the root, such as <c>/0/2</c>.</param>
/// <param name="Message">What is wrong.</param>
public sealed record SchemaViolation(string Path, string Message)
{
    /// <inheritdoc/>
    public override string ToString() => $"{Path}: {Message}";
}

/// <summary>
/// Checks a document against a schema manifest, as <c>Node.check</c> does in TypeScript: known
/// types, required attributes, content expressions, allowed marks and valid mark sets.
/// Attribute values are not checked against their JSON Schemas.
/// </summary>
public static class DocumentValidator
{
    /// <summary>Every violation in the document; empty when it is valid.</summary>
    public static IReadOnlyList<SchemaViolation> Validate(SchemaManifest manifest, DocNode doc)
    {
        var errors = new List<SchemaViolation>();
        if (doc.Type != manifest.TopNode)
            errors.Add(new("/", $"The top node is {doc.Type}, not {manifest.TopNode}."));
        Check(manifest, doc, "", null, errors);
        return errors;
    }

    static void Check(SchemaManifest manifest, DocNode node, string path, NodeTypeSpec? parent, List<SchemaViolation> errors)
    {
        var at = path.Length == 0 ? "/" : path;
        if (!manifest.Nodes.TryGetValue(node.Type, out var type))
        {
            errors.Add(new(at, $"Unknown node type {node.Type}."));
            return;
        }
        if (type.Kind == NodeKind.Text && string.IsNullOrEmpty(node.Text))
            errors.Add(new(at, "A text node has no text."));
        CheckAttrs(type.Attrs, node.Attrs, $"{node.Type}", at, errors);

        var markNames = node.Marks.Select(m => m.Type).ToList();
        foreach (var mark in node.Marks)
        {
            if (!manifest.Marks.TryGetValue(mark.Type, out var markType))
            {
                errors.Add(new(at, $"Unknown mark type {mark.Type}."));
                continue;
            }
            if (parent is not null && !parent.AllowsMark(mark.Type))
                errors.Add(new(at, $"{parent.Name} does not allow mark {mark.Type} in its content."));
            CheckAttrs(markType.Attrs, mark.Attrs, $"mark {mark.Type}", at, errors);
        }
        if (markNames.All(manifest.Marks.ContainsKey) && !IsMarkSet(manifest, markNames))
            errors.Add(new(at, $"The marks [{string.Join(", ", markNames)}] are not in schema order, or one excludes another."));

        if (!type.Content.Matches(node.Content.Select(c => c.Type)))
            errors.Add(new(at, $"{node.Type} cannot hold [{string.Join(", ", node.Content.Select(c => c.Type))}]."));
        for (var i = 0; i < node.Content.Count; i++)
            Check(manifest, node.Content[i], $"{path}/{i}", type, errors);
    }

    static void CheckAttrs(IReadOnlyDictionary<string, AttributeSpec> specs, System.Text.Json.Nodes.JsonObject attrs,
        string owner, string at, List<SchemaViolation> errors)
    {
        foreach (var (name, spec) in specs)
        {
            if (spec.Required && !attrs.ContainsKey(name)) errors.Add(new(at, $"{owner} needs attribute {name}."));
        }
    }

    // Marks must be in rank order, with no type twice and none excluding another.
    static bool IsMarkSet(SchemaManifest manifest, List<string> names)
    {
        for (var i = 1; i < names.Count; i++)
        {
            var prev = manifest.Marks[names[i - 1]];
            var next = manifest.Marks[names[i]];
            if (prev.Rank >= next.Rank || prev.Excludes.Contains(next.Name) || next.Excludes.Contains(prev.Name)) return false;
        }
        return true;
    }
}
