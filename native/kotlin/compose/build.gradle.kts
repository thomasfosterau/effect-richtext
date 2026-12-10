plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.compose.multiplatform)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

kotlin {
    explicitApi()
    // Bytecode for Java 17, whichever JDK runs Gradle.
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }

    jvm("desktop")

    android {
        namespace = "io.github.thomasfosterau.effectrichtext.compose"
        // Compose 1.13's AARs require Android API 37.1 or later.
        compileSdk {
            version = release(37) { minorApiLevel = 1 }
        }
        minSdk = 24
    }

    sourceSets {
        commonMain.dependencies {
            api(project(":core"))
            api(libs.compose.runtime)
            api(libs.compose.foundation)
            implementation(libs.compose.ui)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
        }
        named("desktopTest") {
            resources.srcDir(rootDir.resolve("../fixtures"))
            dependencies {
                implementation(libs.compose.ui.test)
            }
        }
    }
}

// Renders the fixture document to build/snapshot/document.png, for reviewing the renderer without a device.
tasks.register<JavaExec>("snapshot") {
    group = "verification"
    description = "Renders the fixture document to a PNG."
    val desktopTest = kotlin.jvm("desktop").compilations["test"]
    dependsOn(desktopTest.compileTaskProvider)
    classpath = files(desktopTest.output.allOutputs, desktopTest.runtimeDependencyFiles)
    mainClass.set("io.github.thomasfosterau.effectrichtext.compose.SnapshotKt")
    args(layout.buildDirectory.file("snapshot/document.png").get().asFile.absolutePath)
}
