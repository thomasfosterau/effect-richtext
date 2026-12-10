using System;
using System.IO;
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
public static class Program
{
    [STAThread]
    public static void Main(string[] args)
    {
        WinRT.ComWrappersSupport.InitializeComWrappers();
        // The application object registers itself as Application.Current.
        Application.Start(_ => { var app = new App(args); GC.KeepAlive(app); });
    }
}

sealed partial class App : Application
{
    readonly string[] args;
    Window? window;

    public App(string[] args)
    {
        this.args = args;
        // In snapshot mode, record a crash next to the snapshot so CI can print it.
        if (args.Length == 2 && args[0] == "--snapshot")
        {
            var log = args[1] + ".log";
            UnhandledException += (_, e) => File.AppendAllText(log, $"{e.Message}\n{e.Exception}\n");
            AppDomain.CurrentDomain.UnhandledException += (_, e) => File.AppendAllText(log, $"{e.ExceptionObject}\n");
        }
    }

    protected override void OnLaunched(LaunchActivatedEventArgs e)
    {
        Resources.MergedDictionaries.Add(new XamlControlsResources());
        var snapshot = args.Length == 2 && args[0] == "--snapshot" ? args[1] : null;
        var dir = Path.Combine(AppContext.BaseDirectory, "Fixtures");
        var manifestPath = snapshot is null && args.Length > 0 ? args[0] : Path.Combine(dir, "manifest.json");
        var docPath = snapshot is null && args.Length > 1 ? args[1] : Path.Combine(dir, "doc.render.json");
        var view = new RichDocumentView
        {
            Manifest = SchemaManifest.Parse(File.ReadAllText(manifestPath)),
            Document = DocNode.Parse(File.ReadAllText(docPath)),
            Renderer = new RichTextBlockRenderer { BaseUri = new Uri("https://example.invalid/") },
        };
        var root = new Grid { Padding = new Thickness(24), Children = { view } };
        if (snapshot is not null)
        {
            root.RequestedTheme = ElementTheme.Light;
            root.Background = new Microsoft.UI.Xaml.Media.SolidColorBrush(Microsoft.UI.Colors.White);
        }
        window = new Window
        {
            Title = "Effect Rich Text viewer",
            Content = snapshot is null ? new ScrollViewer { Content = root } : root,
        };
        window.AppWindow.Resize(new Windows.Graphics.SizeInt32(900, 1300));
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
