package io.github.thomasfosterau.effectrichtext.compose

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import org.jetbrains.skia.EncodedImageFormat
import java.io.File

/** Renders the fixture document to the PNG named by the first argument. */
fun main(args: Array<String>) {
    val out = File(args.single())
    val scene = ImageComposeScene(width = 900, height = 2000, density = Density(2f)) {
        Box(Modifier.fillMaxSize().background(Color.White).padding(16.dp)) {
            RichText(Fixtures.render, Fixtures.schema)
        }
    }
    try {
        val png = checkNotNull(scene.render().encodeToData(EncodedImageFormat.PNG)) { "PNG encoding failed" }
        out.parentFile?.mkdirs()
        out.writeBytes(png.bytes)
        println("Wrote $out")
    } finally {
        scene.close()
    }
}
