using EffectRichText.Rendering;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace EffectRichText.WinUI;

/// <summary>
/// Shows an Effect Rich Text document, read-only and selectable. Set <see cref="Manifest"/> to the
/// schema manifest and <see cref="Document"/> to the document's render JSON (or its stored JSON,
/// which renders by name and structure only).
/// </summary>
public sealed partial class RichDocumentView : UserControl
{
    /// <summary>Identifies the <see cref="Document"/> property.</summary>
    public static readonly DependencyProperty DocumentProperty = DependencyProperty.Register(
        nameof(Document), typeof(DocNode), typeof(RichDocumentView), new PropertyMetadata(null, Changed));

    /// <summary>Identifies the <see cref="Manifest"/> property.</summary>
    public static readonly DependencyProperty ManifestProperty = DependencyProperty.Register(
        nameof(Manifest), typeof(SchemaManifest), typeof(RichDocumentView), new PropertyMetadata(null, Changed));

    readonly RichTextBlock text = new();
    DocumentLayout? layout;
    RichTextBlockRenderer renderer = new();

    /// <summary>Create the view.</summary>
    public RichDocumentView() => Content = text;

    /// <summary>The document to show.</summary>
    public DocNode? Document
    {
        get => (DocNode?)GetValue(DocumentProperty);
        set => SetValue(DocumentProperty, value);
    }

    /// <summary>The document's schema manifest, for laying out types by structure.</summary>
    public SchemaManifest? Manifest
    {
        get => (SchemaManifest?)GetValue(ManifestProperty);
        set => SetValue(ManifestProperty, value);
    }

    /// <summary>
    /// The layout rules. When null, the view uses the core role rules for <see cref="Manifest"/>.
    /// Set it to add rules for the app's own node types or roles.
    /// </summary>
    public DocumentLayout? Layout
    {
        get => layout;
        set
        {
            layout = value;
            Refresh();
        }
    }

    /// <summary>How the render tree becomes WinUI elements.</summary>
    public RichTextBlockRenderer Renderer
    {
        get => renderer;
        set
        {
            renderer = value;
            Refresh();
        }
    }

    /// <summary>The control the document is rendered into.</summary>
    public RichTextBlock TextBlock => text;

    static void Changed(DependencyObject d, DependencyPropertyChangedEventArgs e) => ((RichDocumentView)d).Refresh();

    void Refresh()
    {
        if (Document is not { } doc)
        {
            text.Blocks.Clear();
            return;
        }
        var rules = layout ?? new DocumentLayout(Manifest);
        renderer.Render(text, rules.Layout(doc));
    }
}
