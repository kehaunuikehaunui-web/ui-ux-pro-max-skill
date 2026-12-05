pluginManagement {
    repositories {
        google()
        // Google-hosted mirror of Maven Central: repo.maven.apache.org rate-limits shared CI/cloud IPs (HTTP 429).
        maven("https://maven-central.storage-download.googleapis.com/maven2/") { name = "MavenCentralMirror" }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Google-hosted mirror of Maven Central: repo.maven.apache.org rate-limits shared CI/cloud IPs (HTTP 429).
        maven("https://maven-central.storage-download.googleapis.com/maven2/") { name = "MavenCentralMirror" }
        mavenCentral()
    }
}

rootProject.name = "khn-ai-offline"

include(":app")
include(":core:common")
include(":core:designsystem")
include(":core:security")
include(":core:data")
include(":ai:engine")
include(":ai:llama")
