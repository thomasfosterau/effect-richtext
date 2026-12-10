using System.Collections.Generic;
using System.Linq;
using System.Text;

namespace EffectRichText.Rendering;

/// <summary>Writes a render tree as indented text, for snapshots and debugging.</summary>
public static class RenderTreeFormatter
{
    /// <summary>The render tree as text, one block per line, with inline styles in brackets.</summary>
    public static string Format(IEnumerable<RenderBlock> blocks)
    {
        var sb = new StringBuilder();
        Write(sb, blocks, "");
        return sb.ToString();
    }

    static void Write(StringBuilder sb, IEnumerable<RenderBlock> blocks, string prefix)
    {
        foreach (var block in blocks)
        {
            var p = block.Placement;
            var place = new string(' ', p.Indent * 2) + new string('>', p.QuoteDepth) + (p.QuoteDepth > 0 ? " " : "") + (p.Marker is { } m ? m + " " : "");
            switch (block)
            {
                case TextBlock t:
                    var kind = t.Kind switch
                    {
                        TextBlockKind.Heading => $"h{t.Level}",
                        TextBlockKind.Code => t.Language is { } lang ? $"code({lang})" : "code",
                        _ => "p",
                    };
                    sb.Append(prefix).Append(place).Append(kind).Append(": ").AppendJoin("", t.Inlines.Select(Inline)).Append('\n');
                    break;
                case RuleBlock:
                    sb.Append(prefix).Append(place).Append("---\n");
                    break;
                case TableBlock table:
                    sb.Append(prefix).Append(place).Append("table\n");
                    foreach (var row in table.Rows)
                    {
                        sb.Append(prefix).Append("  row\n");
                        foreach (var cell in row.Cells)
                        {
                            sb.Append(prefix).Append("    ").Append(cell.Header ? "th" : "td");
                            if (cell.ColSpan > 1 || cell.RowSpan > 1) sb.Append(System.Globalization.CultureInfo.InvariantCulture, $" {cell.ColSpan}x{cell.RowSpan}");
                            sb.Append('\n');
                            Write(sb, cell.Blocks, prefix + "      ");
                        }
                    }
                    break;
                case CustomBlock custom:
                    sb.Append(prefix).Append(place).Append("custom ").Append(custom.Node.Type).Append('\n');
                    break;
            }
        }
    }

    static string Inline(RenderInline inline) => inline switch
    {
        TextRun r => Styled(r.Text.Replace("\n", "\\n", System.StringComparison.Ordinal), r.Style),
        BreakInline => "⏎",
        ImageInline i => Styled($"<img {i.Source}{(i.Alt is { } alt ? $" \"{alt}\"" : "")}>", i.Style),
        _ => "?",
    };

    static string Styled(string text, TextStyle s)
    {
        var tags = new List<string>();
        if (s.Strong) tags.Add("strong");
        if (s.Emphasis) tags.Add("em");
        if (s.Code) tags.Add("code");
        if (s.Strike) tags.Add("strike");
        if (s.Underline) tags.Add("u");
        if (s.Highlight) tags.Add("mark");
        if (s.Subscript) tags.Add("sub");
        if (s.Superscript) tags.Add("sup");
        if (s.Href is { } href) tags.Add($"link {href}");
        return tags.Count == 0 ? text : $"[{string.Join(" ", tags)}: {text}]";
    }
}
