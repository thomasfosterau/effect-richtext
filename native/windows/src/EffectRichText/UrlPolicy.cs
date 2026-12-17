using System;
using System.Collections.Generic;
using System.Linq;

namespace EffectRichText;

/// <summary>
/// The URL schemes a renderer opens or loads, read as effect-richtext's <c>isSafeUrl</c> reads
/// them: tab, LF and CR are dropped anywhere and leading C0 controls and spaces before the scheme
/// is read, so <c>" JaVa\tscript:"</c> is a <c>javascript:</c> URL. Relative URLs and fragments are
/// always admitted.
/// </summary>
public sealed class UrlPolicy
{
    readonly HashSet<string> schemes;

    /// <summary>A policy admitting <paramref name="allowedSchemes"/> (without the colon, in any case).</summary>
    public UrlPolicy(IEnumerable<string> allowedSchemes)
    {
        ArgumentNullException.ThrowIfNull(allowedSchemes);
        schemes = new HashSet<string>(allowedSchemes, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>What links open by default: <c>http</c>, <c>https</c>, <c>mailto</c> and <c>tel</c>.</summary>
    public static UrlPolicy Links { get; } = new(["http", "https", "mailto", "tel"]);

    /// <summary>What images load by default: <c>http</c>, <c>https</c> and <c>data</c>.</summary>
    public static UrlPolicy Images { get; } = new(["http", "https", "data"]);

    /// <summary>The admitted schemes.</summary>
    public IReadOnlyCollection<string> AllowedSchemes => schemes;

    /// <summary>This policy with <paramref name="more"/> admitted too, e.g. <c>UrlPolicy.Links.With("sms")</c>.</summary>
    public UrlPolicy With(params string[] more) => new(schemes.Concat(more));

    /// <summary>Whether <paramref name="url"/> is relative or has one of the allowed schemes.</summary>
    public bool Admits(string url)
    {
        ArgumentNullException.ThrowIfNull(url);
        var cleaned = new string(url.Where(c => c is not ('\t' or '\n' or '\r')).ToArray()).TrimStart(Controls);
        if (cleaned.Length == 0 || !char.IsAsciiLetter(cleaned[0])) return true;
        var end = 1;
        while (end < cleaned.Length && (char.IsAsciiLetterOrDigit(cleaned[end]) || cleaned[end] is '+' or '.' or '-')) end++;
        return end >= cleaned.Length || cleaned[end] != ':' || schemes.Contains(cleaned[..end]);
    }

    static readonly char[] Controls = Enumerable.Range(0, 0x21).Select(c => (char)c).ToArray();
}
