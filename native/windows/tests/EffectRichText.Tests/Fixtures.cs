using System;
using System.IO;

namespace EffectRichText.Tests;

static class Fixtures
{
    public static string Read(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", name));

    public static SchemaManifest Manifest { get; } = SchemaManifest.Parse(Read("manifest.json"));

    public static DocNode Doc { get; } = DocNode.Parse(Read("doc.json"));

    public static DocNode RenderDoc { get; } = DocNode.Parse(Read("doc.render.json"));
}
