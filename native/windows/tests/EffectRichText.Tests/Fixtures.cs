using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace EffectRichText.Tests;

// The shared golden files in native/fixtures, copied next to the test assembly.
static class Fixtures
{
    static string Root => Path.Combine(AppContext.BaseDirectory, "fixtures");

    public static string Read(string path) => File.ReadAllText(Path.Combine(Root, path));

    public static SchemaManifest KitchenSink { get; } = SchemaManifest.Parse(Read("schemas/kitchen-sink.manifest.json"));

    public static IEnumerable<string> Manifests =>
        Directory.GetFiles(Path.Combine(Root, "schemas"), "*.manifest.json").Select(Path.GetFileName).Order()!;

    /// <summary>The names of the documents that have render JSON: `kitchen-sink`, `lists`, ….</summary>
    public static IEnumerable<string> Documents =>
        Directory.GetFiles(Path.Combine(Root, "docs"), "*.render.json")
            .Select(f => Path.GetFileName(f)[..^".render.json".Length]).Order();

    public static IEnumerable<string> InvalidDocuments =>
        Directory.GetFiles(Path.Combine(Root, "docs", "invalid"), "*.json").Select(Path.GetFileName).Order()!;

    public static DocNode Doc(string name) => DocNode.Parse(Read($"docs/{name}.json"));

    public static DocNode RenderDoc(string name) => DocNode.Parse(Read($"docs/{name}.render.json"));

    public static string Layout(string name) => File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Layouts", $"{name}.txt"));
}
