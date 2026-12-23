using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using EffectRichText;
using EffectRichText.WinUI;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace EffectRichText.Viewer;

// Shows a document's render JSON: the fixture by default, or the files named on the command line
// (`Viewer manifest.json doc.render.json`). `Viewer --snapshot out.png` renders the fixture to a
// PNG and exits, for CI.
public sealed partial class App : Application
{
    static readonly string[] FixtureDocuments = ["kitchen-sink", "lists", "marks", "tables"];

    readonly string[] commandLine;
    Window? window;

    public App()
    {
        commandLine = Environment.GetCommandLineArgs()[1..];
        // In snapshot mode, record a crash next to the snapshot so CI can print it.
        if (commandLine.Length == 2 && commandLine[0] == "--snapshot")
        {
            var log = commandLine[1] + ".log";
            UnhandledException += (_, e) => File.AppendAllText(log, $"{e.Message}\n{e.Exception}\n");
            AppDomain.CurrentDomain.UnhandledException += (_, e) => File.AppendAllText(log, $"{e.ExceptionObject}\n");
        }
        InitializeComponent();
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var snapshot = commandLine.Length == 2 && commandLine[0] == "--snapshot" ? commandLine[1] : null;
        var dir = Path.Combine(AppContext.BaseDirectory, "Fixtures");
        var manifestPath = snapshot is null && commandLine.Length > 0 ? commandLine[0] : Path.Combine(dir, "manifest.json");
        var manifest = SchemaManifest.Parse(File.ReadAllText(manifestPath));
        // The fixture documents, or the one named on the command line.
        var docPaths = snapshot is null && commandLine.Length > 1
            ? new[] { commandLine[1] }
            : FixtureDocuments.Select(n => Path.Combine(dir, $"{n}.render.json")).ToArray();
        var root = new StackPanel { Padding = new Thickness(24), Spacing = 24 };
        foreach (var path in docPaths)
        {
            root.Children.Add(new RichDocumentView
            {
                Manifest = manifest,
                Document = DocNode.Parse(File.ReadAllText(path)),
                Renderer = new RichTextBlockRenderer { BaseUri = new Uri("https://example.invalid/") },
            });
        }
        if (snapshot is not null)
        {
            root.RequestedTheme = ElementTheme.Light;
            root.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(Microsoft.UI.Colors.White);
        }
        window = new Window
        {
            Title = "Effect Rich Text viewer",
            // A snapshot can be taller than the screen: a Canvas lays the page out at its full height.
            Content = snapshot is null ? new ScrollViewer { Content = root } : new Canvas { Children = { root } },
        };
        if (snapshot is not null) root.Width = 860;
        window.AppWindow.Resize(new Windows.Graphics.SizeInt32(900, 1000));
        if (snapshot is not null)
        {
            root.Loaded += async (_, _) =>
            {
                // Let images and the embedded blocks' widths settle.
                await Task.Delay(3000);
                await Snapshot(root, snapshot);
                Exit();
            };
        }
        window.Activate();
    }

    static async Task Snapshot(UIElement element, string path)
    {
        var bitmap = new RenderTargetBitmap();
        await bitmap.RenderAsync(element);
        var pixels = await bitmap.GetPixelsAsync();
        using var stream = new InMemoryRandomAccessStream();
        var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, stream);
        encoder.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied,
            (uint)bitmap.PixelWidth, (uint)bitmap.PixelHeight, 96, 96, pixels.ToArray());
        await encoder.FlushAsync();
        var bytes = new byte[stream.Size];
        stream.Seek(0);
        await stream.ReadAsync(bytes.AsBuffer(), (uint)bytes.Length, InputStreamOptions.None);
        await File.WriteAllBytesAsync(path, bytes);
    }
}
