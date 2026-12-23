using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace EffectRichText;

/// <summary>
/// The views of the roles a node or mark plays, by role id, as the TypeScript side computed
/// them for rendering. Empty for stored JSON, which never carries roles.
/// </summary>
public sealed class RoleViews
{
    /// <summary>No roles.</summary>
    public static RoleViews Empty { get; } = new([]);

    readonly IReadOnlyList<KeyValuePair<string, JsonObject>> views;

    RoleViews(IReadOnlyList<KeyValuePair<string, JsonObject>> views) => this.views = views;

    internal static RoleViews FromJson(JsonNode? json) =>
        json is JsonObject o && o.Count > 0
            ? new(o.Select(kv => KeyValuePair.Create(kv.Key, kv.Value as JsonObject ?? [])).ToList())
            : Empty;

    /// <summary>The role ids, in the order the exporter wrote them: a type's own roles before the roles they extend.</summary>
    public IEnumerable<string> Ids => views.Select(kv => kv.Key);

    /// <summary>Whether the carrier plays the role.</summary>
    public bool Plays(string role) => views.Any(kv => kv.Key == role);

    /// <summary>The view of a role the carrier plays, or null.</summary>
    public JsonObject? this[string role] => views.FirstOrDefault(kv => kv.Key == role).Value;

    /// <summary>A string field of a role's view, or null when the role, field or value is absent.</summary>
    public string? GetString(string role, string field) =>
        this[role]?[field] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary>An integer field of a role's view, or null when the role, field or value is absent.</summary>
    public int? GetInt(string role, string field) =>
        this[role]?[field] is JsonValue v && v.TryGetValue<double>(out var d) ? (int)d : null;

    /// <summary>A boolean field of a role's view, or null when the role, field or value is absent.</summary>
    public bool? GetBool(string role, string field) =>
        this[role]?[field] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : null;
}

/// <summary>A mark in a document.</summary>
/// <param name="Type">The mark type's name.</param>
/// <param name="Attrs">The mark's attributes as stored (absent attributes take their defaults).</param>
/// <param name="Roles">The views of the roles the mark plays, in render JSON.</param>
public sealed record MarkNode(string Type, JsonObject Attrs, RoleViews Roles);

/// <summary>A node in a document, read from effect-richtext's document JSON or render JSON.</summary>
public sealed class DocNode
{
    /// <summary>The node type's name.</summary>
    public string Type { get; }

    /// <summary>The node's attributes as stored (absent attributes take their defaults).</summary>
    public JsonObject Attrs { get; }

    /// <summary>The node's children.</summary>
    public IReadOnlyList<DocNode> Content { get; }

    /// <summary>The node's marks.</summary>
    public IReadOnlyList<MarkNode> Marks { get; }

    /// <summary>The text of a text node; null otherwise.</summary>
    public string? Text { get; }

    /// <summary>The views of the roles the node plays, in render JSON.</summary>
    public RoleViews Roles { get; }

    /// <summary>Whether this is a text node.</summary>
    public bool IsText => Text is not null;

    DocNode(string type, JsonObject attrs, IReadOnlyList<DocNode> content, IReadOnlyList<MarkNode> marks, string? text, RoleViews roles)
    {
        Type = type;
        Attrs = attrs;
        Content = content;
        Marks = marks;
        Text = text;
        Roles = roles;
    }

    /// <summary>Read a node from its JSON text: a document's stored JSON or its render JSON.</summary>
    /// <exception cref="DocumentFormatException">The JSON is not a document node.</exception>
    public static DocNode Parse(string json)
    {
        try
        {
            return FromJson(JsonNode.Parse(json));
        }
        catch (JsonException e)
        {
            throw new DocumentFormatException("The document is not valid JSON.", e);
        }
    }

    /// <summary>Read a node from parsed JSON.</summary>
    /// <exception cref="DocumentFormatException">The JSON is not a document node.</exception>
    public static DocNode FromJson(JsonNode? json)
    {
        if (json is not JsonObject o) throw new DocumentFormatException("A node is not a JSON object.");
        var type = TypeOf(o);
        var text = o["text"] is JsonValue t && t.TryGetValue<string>(out var s) ? s : null;
        var content = (o["content"] as JsonArray ?? []).Select(FromJson).ToList();
        var marks = (o["marks"] as JsonArray ?? []).Select(m => m is JsonObject mo
            ? new MarkNode(TypeOf(mo), AttrsOf(mo), RoleViews.FromJson(mo["roles"]))
            : throw new DocumentFormatException("A mark is not a JSON object.")).ToList();
        return new DocNode(type, AttrsOf(o), content, marks, text, RoleViews.FromJson(o["roles"]));
    }

    /// <summary>The concatenated text of this node and its descendants.</summary>
    public string TextContent => Text ?? string.Concat(Content.Select(c => c.TextContent));

    static string TypeOf(JsonObject o) =>
        o["type"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw new DocumentFormatException("A node or mark has no type.");

    static JsonObject AttrsOf(JsonObject o) => o["attrs"] as JsonObject ?? [];
}

/// <summary>Thrown when document JSON cannot be read.</summary>
public sealed class DocumentFormatException : Exception
{
    /// <summary>Create the exception.</summary>
    public DocumentFormatException() { }

    /// <summary>Create the exception with a message.</summary>
    public DocumentFormatException(string message) : base(message) { }

    /// <summary>Create the exception with a message and its cause.</summary>
    public DocumentFormatException(string message, Exception inner) : base(message, inner) { }
}
