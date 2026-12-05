import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

val khnAbis = (findProperty("khn.abis") as String? ?: "arm64-v8a").split(",").map { it.trim() }.filter { it.isNotEmpty() }

android {
    namespace = "com.khn.ai.llama"
    compileSdk = 36
    ndkVersion = "28.2.13676358"

    defaultConfig {
        minSdk = 26
        consumerProguardFiles("consumer-rules.pro")
        ndk { abiFilters += khnAbis }
        externalNativeBuild {
            cmake {
                // One shared C++ runtime for llama, ggml, common and the JNI bridge (exceptions
                // thrown in libllama-common must be catchable in libkhn_llama).
                arguments += listOf("-DANDROID_STL=c++_shared", "-DCMAKE_BUILD_TYPE=Release")
                cppFlags += listOf("-O3")
                cFlags += listOf("-O3")
            }
        }
    }

    buildTypes {
        // The native library is always built optimised: a debug llama.cpp is 10-50x slower.
        debug { externalNativeBuild { cmake { arguments += "-DCMAKE_BUILD_TYPE=Release" } } }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.31.6"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.all {
            it.systemProperty("robolectric.dependency.repo.url", "https://maven-central.storage-download.googleapis.com/maven2")
            // Optional JVM integration test: host build of libkhn_llama.so (ai/llama/src/main/cpp/host)
            // and a GGUF model. The test is skipped when either is missing.
            System.getenv("KHN_HOST_JNI_DIR")?.let { dir -> it.systemProperty("java.library.path", dir) }
            System.getenv("KHN_TEST_MODEL")?.let { model -> it.environment("KHN_TEST_MODEL", model) }
        }
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    api(project(":ai:engine"))
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.kotlinx.coroutines.test)
}
