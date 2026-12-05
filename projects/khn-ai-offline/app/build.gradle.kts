import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

val khnAbis = (findProperty("khn.abis") as String? ?: "arm64-v8a").split(",").map { it.trim() }.filter { it.isNotEmpty() }

// Release signing: keystore.properties (never committed) or environment variables.
val signingProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.isFile) f.inputStream().use { load(it) }
}
fun signingValue(key: String, env: String): String? = signingProps.getProperty(key) ?: System.getenv(env)
val releaseStoreFile = signingValue("storeFile", "KHN_KEYSTORE_FILE")

android {
    namespace = "com.khn.ai"
    compileSdk = 36
    // Same NDK as :ai:llama, required to strip debug symbols from the packaged native libraries.
    ndkVersion = "28.2.13676358"

    defaultConfig {
        applicationId = "com.khn.ai.offline"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        ndk { abiFilters += khnAbis }
    }

    androidResources {
        generateLocaleConfig = true
        // Model files are stored uncompressed: no inflation cost, and openFd() gives the size.
        noCompress += "gguf"
    }

    flavorDimensions += "distribution"
    productFlavors {
        // Without a model: the user imports a GGUF file or downloads one (Internet mode).
        create("lite") { dimension = "distribution"; versionNameSuffix = "-lite" }
        // With the default model inside the APK (src/full/assets/models, see scripts/fetch-default-model.sh).
        create("full") { dimension = "distribution"; versionNameSuffix = "-full" }
    }

    signingConfigs {
        create("release") {
            if (releaseStoreFile != null) {
                storeFile = file(releaseStoreFile)
                storePassword = signingValue("storePassword", "KHN_KEYSTORE_PASSWORD")
                keyAlias = signingValue("keyAlias", "KHN_KEY_ALIAS")
                keyPassword = signingValue("keyPassword", "KHN_KEY_PASSWORD")
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            // R8 stays off until the app can be tested on devices/emulators (JNI and reflection).
            isMinifyEnabled = false
            signingConfig = if (releaseStoreFile != null) signingConfigs.getByName("release") else null
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    packaging {
        // llama.cpp loads its CPU backend variants (libggml-cpu-*.so) by scanning nativeLibraryDir:
        // the libraries must be extracted on installation.
        jniLibs { useLegacyPackaging = true }
        resources { excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "/META-INF/versions/9/OSGI-INF/MANIFEST.MF") }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        // The assets of the "full" flavor are large binary files.
        checkReleaseBuilds = true
        abortOnError = true
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

// The "full" APK must really contain the model: fail early instead of shipping an empty build.
val checkBundledModel by tasks.registering {
    val dir = layout.projectDirectory.dir("src/full/assets/models")
    doLast {
        val files = dir.asFile.listFiles { f -> f.name.endsWith(".gguf") }.orEmpty()
        if (files.isEmpty()) {
            throw GradleException("No model in app/src/full/assets/models. Run scripts/fetch-default-model.sh first.")
        }
    }
}
tasks.matching { it.name.startsWith("preFull") && it.name.endsWith("Build") }.configureEach { dependsOn(checkBundledModel) }

dependencies {
    implementation(project(":core:common"))
    implementation(project(":core:designsystem"))
    implementation(project(":core:security"))
    implementation(project(":core:data"))
    implementation(project(":ai:engine"))
    implementation(project(":ai:llama"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.material3.adaptive.navigation.suite)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    debugImplementation(libs.androidx.compose.ui.tooling)

    testImplementation(libs.junit)
}
