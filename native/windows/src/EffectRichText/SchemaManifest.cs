using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace EffectRichText;

/// <summary>Where a node type sits in a document's structure.</summary>
public enum NodeKind
{
    /// <summary>A text node.</summary>
    Text,
    /// <summary>An inline node other than text (an image, a hard break, a mention).</summary>
    Inline,
    /// <summary>A block whose content is inline.</summary>
    Textblock,
    /// <summary>A block holding blocks, or a leaf block.</summary>
    Block,
}

/// <summary>A role that a node or mark type plays, as the schema manifest describes it.</summary>
/// <param name="Id">The role's id, such as <c>link</c> or <c>website/note-link</c>.</param>
/// <param name="Direct">Whether the type's spec names this role, rather than a role extending it.</param>
/// <param name="Identity">Whether the type's attributes are the role's view as they are.</param>
/// <param name="Settable">Whether the type can be created or edited through the role.</param>
public sealed record RoleBinding(string Id, bool Direct, bool Identity, bool Settable);

/// <summary>An attribute of a node or mark type.</summary>
/// <param name="Required">Whether a document must give the attribute (it has no default).</param>
/// <param name="Default">The default value, when there is one.</param>
public sealed record AttributeSpec(bool Required, JsonNode? Default);

/// <summary>A content expression compiled to a finite automaton. State 0 is the start.</summary>
public sealed class ContentMachine
{
    readonly IReadOnlyList<(bool ValidEnd, IReadOnlyDictionary<string, int> Next)> states;

    internal ContentMachine(IReadOnlyList<(bool, IReadOnlyDictionary<string, int>)> states) => this.states = states;

    /// <summary>Whether a sequence of child node type names matches the expression.</summary>
    public bool Matches(IEnumerable<string> children)
    {
        var state = 0;
        foreach (var child in children)
        {
            if (!states[state].Next.TryGetValue(child, out state)) return false;
        }
        return states[state].ValidEnd;
    }

    /// <summary>The child type names allowed at the start of the content.</summary>
    public IEnumerable<string> FirstTypes => states.Count == 0 ? [] : states[0].Next.Keys;
}

/// <summary>A node type in a schema manifest.</summary>
public sealed record NodeTypeSpec(
    string Name,
    NodeKind Kind,
    bool Inline,
    IReadOnlyList<string> Groups,
    bool Atom,
    bool Leaf,
    bool Code,
    bool PreserveWhitespace,
    ContentMachine Content,
    string ContentExpression,
    IReadOnlyList<string>? AllowedMarks,
    IReadOnlyDictionary<string, AttributeSpec> Attrs,
    IReadOnlyList<RoleBinding> Roles)
{
    /// <summary>Whether marks of the given type may appear on this node's children.</summary>
    public bool AllowsMark(string mark) => AllowedMarks is null || AllowedMarks.Contains(mark);

    /// <summary>Whether this type plays the given role, directly or through a role extending it.</summary>
    public bool Plays(string role) => Roles.Any(r => r.Id == role);
}

/// <summary>A mark type in a schema manifest.</summary>
public sealed record MarkTypeSpec(
    string Name,
    int Rank,
    IReadOnlyList<string> Groups,
    bool Inclusive,
    bool Code,
    IReadOnlyList<string> Excludes,
    IReadOnlyDictionary<string, AttributeSpec> Attrs,
    IReadOnlyList<RoleBinding> Roles)
{
    /// <summary>Whether this type plays the given role, directly or through a role extending it.</summary>
    public bool Plays(string role) => Roles.Any(r => r.Id == role);
}

/// <summary>A role definition in a schema manifest.</summary>
/// <param name="Id">The role's id.</param>
/// <param name="Kind">Where the role may be played: <c>mark</c>, <c>inline</c>, <c>block</c>, <c>textblock</c>, <c>node</c> or <c>any</c>.</param>
/// <param name="Extends">The ids of the roles this role extends.</param>
/// <param name="View">The JSON Schema of the role's view.</param>
public sealed record RoleSpec(string Id, string Kind, IReadOnlyList<string> Extends, JsonNode? View);

/// <summary>
/// A document schema described for native code: the file that effect-richtext's TypeScript
/// exporter writes (format <c>effect-richtext/schema-manifest</c>, version 1).
/// </summary>
public sealed class SchemaManifest
{
    /// <summary>The manifest format version this library reads.</summary>
    public const int SupportedVersion = 1;

    /// <summary>The name of the document's top node type.</summary>
    public string TopNode { get; }

    /// <summary>The node types, by name, in schema order.</summary>
    public IReadOnlyDictionary<string, NodeTypeSpec> Nodes { get; }

    /// <summary>The mark types, by name, in schema (rank) order.</summary>
    public IReadOnlyDictionary<string, MarkTypeSpec> Marks { get; }

    /// <summary>The roles the schema's types play, by id.</summary>
    public IReadOnlyDictionary<string, RoleSpec> Roles { get; }

    SchemaManifest(string topNode, IReadOnlyDictionary<string, NodeTypeSpec> nodes,
        IReadOnlyDictionary<string, MarkTypeSpec> marks, IReadOnlyDictionary<string, RoleSpec> roles)
    {
        TopNode = topNode;
        Nodes = nodes;
        Marks = marks;
        Roles = roles;
    }

    /// <summary>Read a manifest from its JSON text.</summary>
    /// <exception cref="ManifestFormatException">The JSON is not a manifest this library can read.</exception>
    public static SchemaManifest Parse(string json)
    {
        JsonNode? root;
        try
        {
            root = JsonNode.Parse(json);
        }
        catch (JsonException e)
        {
            throw new ManifestFormatException("The manifest is not valid JSON.", e);
        }
        return FromJson(root as JsonObject ?? throw new ManifestFormatException("The manifest is not a JSON object."));
    }

    /// <summary>Read a manifest from parsed JSON.</summary>
    /// <exception cref="ManifestFormatException">The JSON is not a manifest this library can read.</exception>
    public static SchemaManifest FromJson(JsonObject json)
    {
        if (Str(json, "format") != "effect-richtext/schema-manifest")
            throw new ManifestFormatException("The JSON is not an effect-richtext schema manifest.");
        var version = Int(json, "version");
        if (version != SupportedVersion)
            throw new ManifestFormatException($"Manifest version {version} is not supported (expected {SupportedVersion}).");

        var machines = Arr(json, "contentMachines").Select(ParseMachine).ToList();
        var nodes = new Dictionary<string, NodeTypeSpec>();
        foreach (var n in Arr(json, "nodes").Select(Obj))
        {
            var index = Int(n, "content");
            if (index < 0 || index >= machines.Count)
                throw new ManifestFormatException($"Node type {Str(n, "name")} names content machine {index}, which does not exist.");
            var spec = new NodeTypeSpec(
                Str(n, "name"),
                Str(n, "kind") switch
                {
                    "text" => NodeKind.Text,
                    "inline" => NodeKind.Inline,
                    "textblock" => NodeKind.Textblock,
                    "block" => NodeKind.Block,
                    var other => throw new ManifestFormatException($"Unknown node kind: {other}"),
                },
                Bool(n, "inline"),
                Strings(n["groups"]),
                Bool(n, "atom"),
                Bool(n, "leaf"),
                Bool(n, "code"),
                Str(n, "whitespace") == "pre",
                machines[index],
                n["contentExpression"] is JsonValue expr && expr.TryGetValue<string>(out var e) ? e : "",
                n["marks"] is null ? null : Strings(n["marks"]),
                ParseAttrs(n),
                ParseRoles(n));
            nodes.Add(spec.Name, spec);
        }
        var marks = new Dictionary<string, MarkTypeSpec>();
        foreach (var m in Arr(json, "marks").Select(Obj))
        {
            var spec = new MarkTypeSpec(
                Str(m, "name"), Int(m, "rank"), Strings(m["groups"]), Bool(m, "inclusive"), Bool(m, "code"),
                Strings(m["excludes"]), ParseAttrs(m), ParseRoles(m));
            marks.Add(spec.Name, spec);
        }
        var roles = Arr(json, "roles").Select(Obj)
            .Select(r => new RoleSpec(Str(r, "id"), Str(r, "kind"), Strings(r["extends"]), r["view"]?.DeepClone()))
            .ToDictionary(r => r.Id);
        var top = Str(json, "topNode");
        if (!nodes.ContainsKey(top)) throw new ManifestFormatException($"The top node type {top} is not in the manifest.");
        return new SchemaManifest(top, nodes, marks, roles);
    }

    static ContentMachine ParseMachine(JsonNode? machine)
    {
        var states = Arr(Obj(machine), "states").Select(Obj).Select(s =>
        {
            var next = new Dictionary<string, int>();
            foreach (var edge in Arr(s, "next"))
            {
                var pair = edge as JsonArray ?? throw new ManifestFormatException("A content machine edge is not a pair.");
                next[(string?)pair[0] ?? ""] = (int?)pair[1] ?? 0;
            }
            return (Bool(s, "validEnd"), (IReadOnlyDictionary<string, int>)next);
        }).ToList();
        return new ContentMachine(states);
    }

    static Dictionary<string, AttributeSpec> ParseAttrs(JsonObject type) =>
        (type["attrs"] as JsonObject ?? []).ToDictionary(
            kv => kv.Key,
            kv => new AttributeSpec(Bool(Obj(kv.Value), "required"), Obj(kv.Value)["default"]?.DeepClone()));

    static List<RoleBinding> ParseRoles(JsonObject type) =>
        Arr(type, "roles").Select(Obj)
            .Select(r => new RoleBinding(Str(r, "id"), Bool(r, "direct"), Str(r, "projection") == "identity", Bool(r, "settable")))
            .ToList();

    static JsonObject Obj(JsonNode? node) => node as JsonObject ?? throw new ManifestFormatException("Expected a JSON object.");

    static JsonArray Arr(JsonObject o, string key) =>
        o[key] as JsonArray ?? throw new ManifestFormatException($"Expected an array at \"{key}\".");

    static string Str(JsonObject o, string key) =>
        o[key] is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw new ManifestFormatException($"Expected a string at \"{key}\".");

    static int Int(JsonObject o, string key) =>
        o[key] is JsonValue v && v.TryGetValue<int>(out var i) ? i : throw new ManifestFormatException($"Expected an integer at \"{key}\".");

    static bool Bool(JsonObject o, string key) => o[key] is JsonValue v && v.TryGetValue<bool>(out var b) && b;

    static List<string> Strings(JsonNode? node) =>
        (node as JsonArray ?? []).Select(x => (string?)x ?? "").ToList();
}

/// <summary>Thrown when a schema manifest cannot be read.</summary>
public sealed class ManifestFormatException : Exception
{
    /// <summary>Create the exception.</summary>
    public ManifestFormatException() { }

    /// <summary>Create the exception with a message.</summary>
    public ManifestFormatException(string message) : base(message) { }

    /// <summary>Create the exception with a message and its cause.</summary>
    public ManifestFormatException(string message, Exception inner) : base(message, inner) { }
}
