using System;
using System.Collections.Generic;
using System.Linq;
using EffectRichText.Rendering;
using Microsoft.UI;
using Microsoft.UI.Text;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Documents;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using RenderTextBlock = EffectRichText.Rendering.TextBlock;

namespace EffectRichText.WinUI;

/// <summary>Called when a link in a rendered document is clicked.</summary>
/// <param name="href">The link's target as the document gives it, which may be relative.</param>
public delegate void LinkClickHandler(string href);

/// <summary>
/// Fills a <see cref="RichTextBlock"/> from a render tree. The whole document goes into one
/// control, so selection and copy run across blocks. RichTextBlock has only paragraphs, so lists
/// and quotes become indented paragraphs, and tables, rules and custom blocks are embedded
/// elements in paragraphs of their own.
/// </summary>
public sealed class RichTextBlockRenderer
{
    /// <summary>Sizes, fonts and brushes.</summary>
    public RichTextTheme Theme { get; init; } = RichTextTheme.Default;

    /// <summary>The base for relative image sources; relative images are skipped without one.</summary>
    public Uri? BaseUri { get; init; }

    /// <summary>
    /// Handles link clicks. When null, absolute links open in the default browser and relative
    /// links do nothing.
    /// </summary>
    public LinkClickHandler? LinkClicked { get; init; }

    /// <summary>Draws a <see cref="CustomBlock"/>; custom blocks are skipped without it.</summary>
    public Func<DocNode, FrameworkElement?>? CustomBlock { get; init; }

    /// <summary>Replace the target's content with the blocks.</summary>
    public void Render(RichTextBlock target, IEnumerable<RenderBlock> blocks)
    {
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(blocks);
        target.Blocks.Clear();
        target.TextHighlighters.Clear();
        target.FontSize = Theme.FontSize;
        target.IsTextSelectionEnabled = true;
        target.TextWrapping = TextWrapping.Wrap;
        var highlighted = new List<TextElement>();
        foreach (var block in blocks) target.Blocks.Add(Paragraph(target, block, highlighted));
        if (highlighted.Count > 0) Highlight(target, highlighted);
    }

    Paragraph Paragraph(RichTextBlock target, RenderBlock block, List<TextElement> highlighted)
    {
        var placement = block.Placement;
        var indent = placement.Indent * Theme.IndentWidth;
        var p = new Paragraph { Margin = new Thickness(indent, 0, 0, Theme.BlockSpacing) };
        if (placement.QuoteDepth > 0 && Theme.QuoteForeground is { } quote) p.Foreground = quote;
        if (placement.Marker is { } marker)
        {
            // A hanging indent: the marker sits in the gutter the list's indent left.
            p.TextIndent = -Theme.IndentWidth * 0.75;
            p.Inlines.Add(new Run { Text = marker + " " });
        }
        switch (block)
        {
            case RenderTextBlock text:
                if (text.Kind == TextBlockKind.Heading)
                {
                    p.FontSize = Theme.HeadingSize(text.Level);
                    p.FontWeight = FontWeights.SemiBold;
                    p.Margin = p.Margin with { Top = Theme.BlockSpacing };
                }
                if (text.Kind == TextBlockKind.Code) p.FontFamily = Theme.CodeFont;
                foreach (var inline in text.Inlines) p.Inlines.Add(Inline(inline, highlighted));
                break;
            case RuleBlock:
                p.Inlines.Add(Embed(target, new Rectangle { Height = 1, Fill = Theme.RuleBrush ?? new SolidColorBrush(Colors.Gray) }, indent));
                break;
            case TableBlock table:
                p.Inlines.Add(Embed(target, Table(table), indent));
                break;
            case CustomBlock custom when CustomBlock?.Invoke(custom.Node) is { } element:
                p.Inlines.Add(Embed(target, element, indent));
                break;
        }
        return p;
    }

    Inline Inline(RenderInline inline, List<TextElement> highlighted)
    {
        var style = inline switch
        {
            TextRun r => r.Style,
            ImageInline i => i.Style,
            _ => TextStyle.Plain,
        };
        Inline result = inline switch
        {
            TextRun run => Lines(run.Text),
            BreakInline => new LineBreak(),
            ImageInline image => Image(image),
            _ => new Run(),
        };
        if (style.Href is { } href && result is not InlineUIContainer)
        {
            var link = new Hyperlink();
            if (LinkClicked is { } clicked) link.Click += (_, _) => clicked(href);
            else if (Uri.TryCreate(href, UriKind.Absolute, out var uri)) link.NavigateUri = uri;
            if (style.LinkTitle is { } title) ToolTipService.SetToolTip(link, title);
            link.Inlines.Add(result);
            result = link;
        }
        if (result is not InlineUIContainer) Style(result, style, highlighted);
        return result;
    }

    // A run with line breaks (a code block) becomes runs and LineBreaks.
    static Inline Lines(string text)
    {
        var lines = text.Split('\n');
        if (lines.Length == 1) return new Run { Text = text };
        var span = new Span();
        for (var i = 0; i < lines.Length; i++)
        {
            if (i > 0) span.Inlines.Add(new LineBreak());
            if (lines[i].Length > 0) span.Inlines.Add(new Run { Text = lines[i] });
        }
        return span;
    }

    void Style(Inline inline, TextStyle style, List<TextElement> highlighted)
    {
        if (style.Strong) inline.FontWeight = FontWeights.Bold;
        if (style.Emphasis) inline.FontStyle = Windows.UI.Text.FontStyle.Italic;
        if (style.Code) inline.FontFamily = Theme.CodeFont;
        var decorations = Windows.UI.Text.TextDecorations.None;
        if (style.Strike) decorations |= Windows.UI.Text.TextDecorations.Strikethrough;
        if (style.Underline) decorations |= Windows.UI.Text.TextDecorations.Underline;
        if (decorations != Windows.UI.Text.TextDecorations.None) inline.TextDecorations = decorations;
        if (style.Subscript) Typography.SetVariants(inline, FontVariants.Subscript);
        if (style.Superscript) Typography.SetVariants(inline, FontVariants.Superscript);
        if (style.Highlight) highlighted.Add(inline);
    }

    Inline Image(ImageInline image)
    {
        if (!Uri.TryCreate(image.Source, UriKind.Absolute, out var uri) &&
            !(BaseUri is not null && Uri.TryCreate(BaseUri, image.Source, out uri)))
            return new Run { Text = image.Alt ?? "" };
        var element = new Image { Source = new BitmapImage(uri), Stretch = Stretch.Uniform, MaxHeight = 480 };
        if (image.Alt is { } alt) Microsoft.UI.Xaml.Automation.AutomationProperties.SetName(element, alt);
        if (image.Title is { } title) ToolTipService.SetToolTip(element, title);
        return new InlineUIContainer { Child = element };
    }

    // Embedded blocks span the text width, which is known only once laid out. It is read from the
    // control's parent: the RichTextBlock's own width grows to fit its widest line, embeds included.
    static InlineUIContainer Embed(RichTextBlock target, FrameworkElement element, double indent)
    {
        void Fit()
        {
            var width = target.Parent is FrameworkElement { ActualWidth: > 0 } parent
                ? parent.ActualWidth
                : target.ActualWidth;
            element.Width = Math.Max(0, width - target.Padding.Left - target.Padding.Right - indent);
        }
        Fit();
        target.SizeChanged += (_, _) => Fit();
        if (target.Parent is FrameworkElement container) container.SizeChanged += (_, _) => Fit();
        return new InlineUIContainer { Child = element };
    }

    Grid Table(TableBlock table)
    {
        var grid = new Grid();
        var border = Theme.RuleBrush ?? new SolidColorBrush(Colors.Gray);
        // Cells taken by row spans from rows above, by (row, column).
        var taken = new HashSet<(int, int)>();
        var columns = 0;
        for (var r = 0; r < table.Rows.Count; r++)
        {
            grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            var c = 0;
            foreach (var cell in table.Rows[r].Cells)
            {
                while (taken.Contains((r, c))) c++;
                var content = new RichTextBlock();
                Render(content, cell.Blocks);
                if (cell.Header) content.FontWeight = FontWeights.SemiBold;
                var box = new Border { BorderBrush = border, BorderThickness = new Thickness(0.5), Padding = new Thickness(6, 4, 6, 0), Child = content };
                Grid.SetRow(box, r);
                Grid.SetColumn(box, c);
                Grid.SetColumnSpan(box, cell.ColSpan);
                Grid.SetRowSpan(box, cell.RowSpan);
                grid.Children.Add(box);
                for (var dr = 0; dr < cell.RowSpan; dr++)
                    for (var dc = 0; dc < cell.ColSpan; dc++) taken.Add((r + dr, c + dc));
                c += cell.ColSpan;
            }
            columns = Math.Max(columns, c);
        }
        for (var i = 0; i < columns; i++) grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        return grid;
    }

    // RichTextBlock highlights by character range, which is known only once the blocks are in place.
    void Highlight(RichTextBlock target, IEnumerable<TextElement> elements)
    {
        var highlighter = new TextHighlighter { Background = Theme.HighlightBackground ?? new SolidColorBrush(Colors.Yellow) };
        foreach (var element in elements)
        {
            var start = element.ContentStart.Offset;
            highlighter.Ranges.Add(new TextRange { StartIndex = start, Length = element.ContentEnd.Offset - start });
        }
        target.TextHighlighters.Add(highlighter);
    }
}
