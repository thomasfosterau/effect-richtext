using System;
using System.IO;
using EffectRichText;
using EffectRichText.WinUI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace EffectRichText.Viewer;

// Shows a document's render JSON: the fixture by default, or the files named on the command line
// (`Viewer manifest.json doc.render.json`).
public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        WinRT.ComWrappersSupport.InitializeComWrappers();
        Application.Start(_ => _ = new App(args));
    }
}

sealed partial class App(string[] args) : Application
{
    Window? window;

    protected override void OnLaunched(LaunchActivatedEventArgs e)
    {
        Resources.MergedDictionaries.Add(new XamlControlsResources());
        var dir = Path.Combine(AppContext.BaseDirectory, "Fixtures");
        var manifestPath = args.Length > 0 ? args[0] : Path.Combine(dir, "manifest.json");
        var docPath = args.Length > 1 ? args[1] : Path.Combine(dir, "doc.render.json");
        var view = new RichDocumentView
        {
            Manifest = SchemaManifest.Parse(File.ReadAllText(manifestPath)),
            Document = DocNode.Parse(File.ReadAllText(docPath)),
            Renderer = new RichTextBlockRenderer { BaseUri = new Uri("https://example.invalid/") },
        };
        window = new Window
        {
            Title = "Effect Rich Text viewer",
            Content = new ScrollViewer { Content = view, Padding = new Thickness(24) },
        };
        window.Activate();
    }
}
