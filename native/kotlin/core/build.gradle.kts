plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kotlin.multiplatform.library)
}

kotlin {
    explicitApi()
    // Bytecode for Java 17, whichever JDK runs Gradle.
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }

    jvm()

    android {
        namespace = "io.github.thomasfosterau.effectrichtext.core"
        // Compose 1.13's AARs require Android API 37.1 or later.
        compileSdk {
            version = release(37) { minorApiLevel = 1 }
        }
        minSdk = 24
    }

    sourceSets {
        commonMain.dependencies {
            api(libs.kotlinx.serialization.json)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
        }
        jvmTest {
            // The documents and manifests every native package replays.
            resources.srcDir(rootDir.resolve("../fixtures"))
        }
    }
}
