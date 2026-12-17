using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json.Nodes;

namespace EffectRichText.Rendering;

/// <summary>Lays out a block node: emits blocks through the context.</summary>
public delegate void BlockRule(DocNode node, Placement placement, LayoutContext context);

/// <summary>Lays out an inline node other than text, given the style of its marks.</summary>
public delegate IEnumerable<RenderInline> InlineRule(DocNode node, TextStyle style, LayoutContext context);

/// <summary>Applies a mark to a style.</summary>
public delegate TextStyle MarkRule(MarkNode mark, TextStyle style);

/// <summary>
/// Turns a document into a platform-neutral render tree. Each node or mark is laid out by the
/// first rule that applies: a rule for its type name, then a rule for one of the roles it plays
/// (in render JSON), then a rule derived from its structure in the schema manifest. So a node the
/// app has never heard of still renders by what it is (a note link as a link) or where it sits
/// (an unknown textblock as a paragraph).
/// </summary>
/// <remarks>Roles are only present in render JSON; laying out stored JSON uses names and structure.</remarks>
public sealed class DocumentLayout
{
    /// <summary>Block rules by node type name. They take precedence over role rules.</summary>
    public Dictionary<string, BlockRule> BlocksByName { get; } = new();
    /// <summary>Block rules by role id.</summary>
    public Dictionary<string, BlockRule> BlocksByRole { get; } = new();
    /// <summary>Inline rules by node type name. They take precedence over role rules.</summary>
    public Dictionary<string, InlineRule> InlinesByName { get; } = new();
    /// <summary>Inline rules by role id.</summary>
    public Dictionary<string, InlineRule> InlinesByRole { get; } = new();
    /// <summary>Mark rules by mark type name. They take precedence over role rules.</summary>
    public Dictionary<string, MarkRule> MarksByName { get; } = new();
    /// <summary>Mark rules by role id.</summary>
    public Dictionary<string, MarkRule> MarksByRole { get; } = new();

    /// <summary>The schema manifest, for structural fallbacks; without one, structure is inferred from content.</summary>
    public SchemaManifest? Manifest { get; }

    /// <summary>The link targets the layout keeps; a link outside it lays out as plain text.</summary>
    public UrlPolicy LinkPolicy { get; init; } = UrlPolicy.Links;

    /// <summary>The image sources the layout keeps; an image outside it lays out as its alternative text.</summary>
    public UrlPolicy ImagePolicy { get; init; } = UrlPolicy.Images;

    string? Link(string? href) => href is not null && LinkPolicy.Admits(href) ? href : null;

    /// <summary>Create a layout with the rules for effect-richtext's core roles.</summary>
    public DocumentLayout(SchemaManifest? manifest = null)
    {
        Manifest = manifest;
        BlocksByRole["paragraph"] = (n, p, c) => c.Emit(new TextBlock(p, TextBlockKind.Paragraph, 0, null, c.Inlines(n)));
        BlocksByRole["heading"] = (n, p, c) =>
            c.Emit(new TextBlock(p, TextBlockKind.Heading, Math.Clamp(n.Roles.GetInt("heading", "level") ?? 1, 1, 6), null, c.Inlines(n)));
        BlocksByRole["code_block"] = (n, p, c) =>
            c.Emit(new TextBlock(p, TextBlockKind.Code, 0, n.Roles.GetString("code_block", "language"), c.Inlines(n)));
        BlocksByRole["blockquote"] = (n, p, c) => c.Children(n, p with { Indent = p.Indent + 1, QuoteDepth = p.QuoteDepth + 1 });
        BlocksByRole["horizontal_rule"] = (_, p, c) => c.Emit(new RuleBlock(p));
        BlocksByRole["table"] = (n, p, c) => c.Emit(new TableBlock(p, n.Content.Select(row => new TableRow(
            row.Content.Select(cell => new TableCell(
                cell.Roles.Plays("table_header") || cell.Type == "table_header",
                CellSpan(cell, "colspan"),
                CellSpan(cell, "rowspan"),
                c.Nested(cell.Content))).ToList())).ToList()));
        BlocksByRole["bullet_list"] = (n, p, c) => List(n, p, c, false, 1);
        BlocksByRole["ordered_list"] = (n, p, c) => List(n, p, c, true, n.Roles.GetInt("ordered_list", "start") ?? 1);

        InlinesByRole["hard_break"] = (_, _, _) => [new BreakInline()];
        InlinesByRole["image"] = (n, s, _) =>
        {
            var src = n.Roles.GetString("image", "src");
            var alt = n.Roles.GetString("image", "alt");
            return src is not null && ImagePolicy.Admits(src)
                ? [new ImageInline(src, alt, n.Roles.GetString("image", "title"), s)]
                : [new TextRun(alt ?? "image", s)];
        };
        // An inline node that is a link (a note link, a mention): its title or target, linked.
        InlinesByRole["link"] = (n, s, _) =>
        {
            var href = n.Roles.GetString("link", "href");
            var title = n.Roles.GetString("link", "title");
            return [new TextRun(title ?? href ?? n.Type, s with { Href = Link(href), LinkTitle = title })];
        };

        MarksByRole["strong"] = (_, s) => s with { Strong = true };
        MarksByRole["emphasis"] = (_, s) => s with { Emphasis = true };
        MarksByRole["code"] = (_, s) => s with { Code = true };
        MarksByRole["strike"] = (_, s) => s with { Strike = true };
        MarksByRole["underline"] = (_, s) => s with { Underline = true };
        MarksByRole["highlight"] = (_, s) => s with { Highlight = true };
        MarksByRole["subscript"] = (_, s) => s with { Subscript = true };
        MarksByRole["superscript"] = (_, s) => s with { Superscript = true };
        MarksByRole["link"] = (m, s) => s with { Href = Link(m.Roles.GetString("link", "href")), LinkTitle = m.Roles.GetString("link", "title") };
    }

    /// <summary>Lay out a document (or any node's content) as blocks.</summary>
    public IReadOnlyList<RenderBlock> Layout(DocNode doc)
    {
        var context = new LayoutContext(this);
        context.Children(doc, Placement.Root);
        return context.Blocks;
    }

    internal static T? Find<T>(Dictionary<string, T> byName, Dictionary<string, T> byRole, string name, RoleViews roles)
        where T : Delegate
    {
        if (byName.TryGetValue(name, out var rule)) return rule;
        foreach (var role in roles.Ids)
        {
            if (byRole.TryGetValue(role, out rule)) return rule;
        }
        return null;
    }

    internal NodeKind KindOf(DocNode node)
    {
        if (node.IsText) return NodeKind.Text;
        if (Manifest?.Nodes.TryGetValue(node.Type, out var spec) == true) return spec.Kind;
        return node.Content.Count > 0 && node.Content.All(c => c.IsText || KindOf(c) == NodeKind.Inline)
            ? NodeKind.Textblock
            : NodeKind.Block;
    }

    static void List(DocNode list, Placement placement, LayoutContext context, bool ordered, int start)
    {
        var number = start;
        foreach (var item in list.Content)
        {
            var marker = ordered ? string.Create(CultureInfo.InvariantCulture, $"{number++}.") : "•";
            context.Children(item, placement with { Indent = placement.Indent + 1, Marker = marker });
        }
    }

    static int CellSpan(DocNode cell, string field) =>
        Math.Max(1, cell.Roles.GetInt("table_header", field) ?? cell.Roles.GetInt("table_cell", field) ?? IntAttr(cell.Attrs, field) ?? 1);

    static int? IntAttr(JsonObject attrs, string name) =>
        attrs[name] is JsonValue v && v.TryGetValue<double>(out var d) ? (int)d : null;
}

/// <summary>What rules use to lay out content: emit blocks, and lay out children, inlines and nested documents.</summary>
public sealed class LayoutContext
{
    readonly DocumentLayout layout;
    readonly List<RenderBlock> blocks = [];

    internal LayoutContext(DocumentLayout layout) => this.layout = layout;

    /// <summary>The blocks emitted so far.</summary>
    public IReadOnlyList<RenderBlock> Blocks => blocks;

    /// <summary>The layout these rules belong to.</summary>
    public DocumentLayout Layout => layout;

    /// <summary>Add a block.</summary>
    public void Emit(RenderBlock block) => blocks.Add(block);

    /// <summary>Lay out a block node by the first rule that applies.</summary>
    public void Block(DocNode node, Placement placement)
    {
        var rule = DocumentLayout.Find(layout.BlocksByName, layout.BlocksByRole, node.Type, node.Roles);
        if (rule is not null)
        {
            rule(node, placement, this);
            return;
        }
        switch (layout.KindOf(node))
        {
            case NodeKind.Textblock:
                Emit(new TextBlock(placement, TextBlockKind.Paragraph, 0, null, Inlines(node)));
                break;
            case NodeKind.Text or NodeKind.Inline:
                // Inline content where a block belongs: wrap it in a paragraph.
                Emit(new TextBlock(placement, TextBlockKind.Paragraph, 0, null, Inline(node, TextStyle.Plain)));
                break;
            default:
                Children(node, placement);
                break;
        }
    }

    /// <summary>Lay out a node's children as blocks. A list marker goes to the first child only.</summary>
    public void Children(DocNode node, Placement placement)
    {
        for (var i = 0; i < node.Content.Count; i++)
            Block(node.Content[i], i == 0 ? placement : placement with { Marker = null });
    }

    /// <summary>Lay out a textblock's content as inlines.</summary>
    public IReadOnlyList<RenderInline> Inlines(DocNode textblock) =>
        textblock.Content.SelectMany(child => Inline(child, Style(child.Marks))).ToList();

    /// <summary>Lay out blocks as a document of their own (a table cell, a sidenote).</summary>
    public IReadOnlyList<RenderBlock> Nested(IEnumerable<DocNode> content)
    {
        var nested = new LayoutContext(layout);
        foreach (var node in content) nested.Block(node, Placement.Root);
        return nested.Blocks;
    }

    /// <summary>The style of a run with the given marks, applied in order.</summary>
    public TextStyle Style(IEnumerable<MarkNode> marks) =>
        marks.Aggregate(TextStyle.Plain, (style, mark) =>
            DocumentLayout.Find(layout.MarksByName, layout.MarksByRole, mark.Type, mark.Roles) is { } rule ? rule(mark, style) : style);

    List<RenderInline> Inline(DocNode node, TextStyle style)
    {
        if (node.Text is { } text) return [new TextRun(text, style)];
        var rule = DocumentLayout.Find(layout.InlinesByName, layout.InlinesByRole, node.Type, node.Roles);
        if (rule is not null) return rule(node, style, this).ToList();
        // An inline node no rule knows: its content if it has any, else a label.
        if (node.Content.Count > 0) return node.Content.SelectMany(c => Inline(c, Style(node.Marks.Concat(c.Marks)))).ToList();
        return [new TextRun(Label(node), style)];
    }

    static string Label(DocNode node)
    {
        foreach (var key in (string[])["label", "title", "alt", "name", "text"])
        {
            if (node.Attrs[key] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length > 0) return s;
        }
        return $"[{node.Type}]";
    }
}
