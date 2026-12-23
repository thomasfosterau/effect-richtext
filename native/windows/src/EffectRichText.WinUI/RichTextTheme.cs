using System;
using Microsoft.UI.Xaml.Media;

namespace EffectRichText.WinUI;

/// <summary>Sizes, fonts and brushes the renderer uses. Null brushes inherit from the control.</summary>
public sealed record RichTextTheme
{
    /// <summary>The default theme, on the WinUI type ramp.</summary>
    public static RichTextTheme Default { get; } = new();

    /// <summary>Body text size.</summary>
    public double FontSize { get; init; } = 14;

    /// <summary>Heading sizes for levels 1 to 6.</summary>
    public double[] HeadingSizes { get; init; } = [28, 24, 20, 18, 16, 14];

    /// <summary>The font of code blocks and inline code.</summary>
    public FontFamily CodeFont { get; init; } = new("Cascadia Mono, Consolas, Courier New");

    /// <summary>The indent of each level of list or quote nesting.</summary>
    public double IndentWidth { get; init; } = 24;

    /// <summary>Space after each block.</summary>
    public double BlockSpacing { get; init; } = 8;

    /// <summary>The colour of quoted text and the quote bar.</summary>
    public Brush? QuoteForeground { get; init; }

    /// <summary>The colour of horizontal rules and table borders.</summary>
    public Brush? RuleBrush { get; init; }

    /// <summary>The background of highlighted text.</summary>
    public Brush? HighlightBackground { get; init; }

    /// <summary>The size of a heading of the given level.</summary>
    public double HeadingSize(int level) => HeadingSizes[Math.Clamp(level, 1, HeadingSizes.Length) - 1];
}
