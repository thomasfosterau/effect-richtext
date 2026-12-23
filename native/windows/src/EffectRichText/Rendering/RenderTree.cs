using System.Collections.Generic;

namespace EffectRichText.Rendering;

/// <summary>How a run of inline content is styled, accumulated from its marks.</summary>
public sealed record TextStyle
{
    /// <summary>No styling.</summary>
    public static TextStyle Plain { get; } = new();

    /// <summary>Strong importance (bold).</summary>
    public bool Strong { get; init; }
    /// <summary>Emphasis (italic).</summary>
    public bool Emphasis { get; init; }
    /// <summary>Inline code (monospace).</summary>
    public bool Code { get; init; }
    /// <summary>Struck through.</summary>
    public bool Strike { get; init; }
    /// <summary>Underlined.</summary>
    public bool Underline { get; init; }
    /// <summary>Highlighted.</summary>
    public bool Highlight { get; init; }
    /// <summary>Subscript.</summary>
    public bool Subscript { get; init; }
    /// <summary>Superscript.</summary>
    public bool Superscript { get; init; }
    /// <summary>The link target when the run is a link.</summary>
    public string? Href { get; init; }
    /// <summary>The link's title (a tooltip) when it has one.</summary>
    public string? LinkTitle { get; init; }
}

/// <summary>A piece of inline content.</summary>
public abstract record RenderInline;

/// <summary>A run of text with one style.</summary>
public sealed record TextRun(string Text, TextStyle Style) : RenderInline;

/// <summary>A line break inside a block.</summary>
public sealed record BreakInline : RenderInline;

/// <summary>An inline image.</summary>
public sealed record ImageInline(string Source, string? Alt, string? Title, TextStyle Style) : RenderInline;

/// <summary>Where a block sits: list and quote nesting, and the list marker of a list item's first block.</summary>
/// <param name="Indent">Nesting depth of lists and quotes.</param>
/// <param name="QuoteDepth">How many quotes the block is inside.</param>
/// <param name="Marker">The list marker (<c>•</c>, <c>3.</c>) when the block starts a list item.</param>
public sealed record Placement(int Indent = 0, int QuoteDepth = 0, string? Marker = null)
{
    /// <summary>The top level.</summary>
    public static Placement Root { get; } = new();
}

/// <summary>A block in a laid-out document. Lists and quotes are flattened into placements.</summary>
public abstract record RenderBlock(Placement Placement);

/// <summary>What a text block is.</summary>
public enum TextBlockKind
{
    /// <summary>A paragraph.</summary>
    Paragraph,
    /// <summary>A heading; see <see cref="TextBlock.Level"/>.</summary>
    Heading,
    /// <summary>A code block: monospace, whitespace kept.</summary>
    Code,
}

/// <summary>A block of inline content.</summary>
/// <param name="Placement">Where the block sits.</param>
/// <param name="Kind">What the block is.</param>
/// <param name="Level">The heading level (1 to 6) for a heading; 0 otherwise.</param>
/// <param name="Language">A code block's language, when known.</param>
/// <param name="Inlines">The block's content.</param>
public sealed record TextBlock(Placement Placement, TextBlockKind Kind, int Level, string? Language, IReadOnlyList<RenderInline> Inlines)
    : RenderBlock(Placement);

/// <summary>A horizontal rule.</summary>
public sealed record RuleBlock(Placement Placement) : RenderBlock(Placement);

/// <summary>A table cell: its blocks are laid out like a document of their own.</summary>
public sealed record TableCell(bool Header, int ColSpan, int RowSpan, IReadOnlyList<RenderBlock> Blocks);

/// <summary>A table row.</summary>
public sealed record TableRow(IReadOnlyList<TableCell> Cells);

/// <summary>A table.</summary>
public sealed record TableBlock(Placement Placement, IReadOnlyList<TableRow> Rows) : RenderBlock(Placement);

/// <summary>A block an app draws itself (a flowchart, an embed): the renderer passes its node through.</summary>
public sealed record CustomBlock(Placement Placement, DocNode Node) : RenderBlock(Placement);
