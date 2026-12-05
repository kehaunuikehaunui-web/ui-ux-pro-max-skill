package com.khn.ai.engine.catalog

import com.khn.ai.core.common.DeviceTier

/**
 * Curated open-source models verified with the bundled engine (host tests, see docs/STATUS.md).
 * Sizes and SHA-256 come from the Hugging Face repositories; every download and every import of a
 * catalog file is checked against them.
 */
data class CatalogModel(
    val id: String,
    val displayName: String,
    val family: String,
    val parameterLabel: String,
    val quantization: String,
    val fileName: String,
    val sizeBytes: Long,
    val sha256: String,
    val downloadUrl: String,
    val license: String,
    val licenseUrl: String,
    val recommendedTier: DeviceTier,
    val languages: String,
)

object ModelCatalog {
    val QWEN35_0_8B = CatalogModel(
        id = "qwen3.5-0.8b-q4_0",
        displayName = "Qwen3.5 0.8B",
        family = "Qwen3.5 (Alibaba)",
        parameterLabel = "0.8B",
        quantization = "Q4_0",
        fileName = "Qwen3.5-0.8B-Q4_0.gguf",
        sizeBytes = 563_036_064L,
        sha256 = "57d1997790d1744fba5b40a7317df71ea5e2acee28c47e78f0cce39c0703f8cf",
        downloadUrl = "https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_0.gguf",
        license = "Apache-2.0",
        licenseUrl = "https://huggingface.co/Qwen/Qwen3.5-0.8B",
        recommendedTier = DeviceTier.MODEST,
        languages = "201 languages (fr, en, es…)",
    )

    val QWEN35_2B = CatalogModel(
        id = "qwen3.5-2b-q4_0",
        displayName = "Qwen3.5 2B",
        family = "Qwen3.5 (Alibaba)",
        parameterLabel = "2B",
        quantization = "Q4_0",
        fileName = "Qwen3.5-2B-Q4_0.gguf",
        sizeBytes = 1_214_873_856L,
        sha256 = "cd70221bebaee0503e0f6717e174250cd7825aa88438b3aabec9ad55731d9bb1",
        downloadUrl = "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_0.gguf",
        license = "Apache-2.0",
        licenseUrl = "https://huggingface.co/Qwen/Qwen3.5-2B",
        recommendedTier = DeviceTier.INTERMEDIATE,
        languages = "201 languages (fr, en, es…)",
    )

    val QWEN35_4B = CatalogModel(
        id = "qwen3.5-4b-q4_0",
        displayName = "Qwen3.5 4B",
        family = "Qwen3.5 (Alibaba)",
        parameterLabel = "4B",
        quantization = "Q4_0",
        fileName = "Qwen3.5-4B-Q4_0.gguf",
        sizeBytes = 2_583_221_408L,
        sha256 = "298fcb5fe7a77ccc79745ae24751560c5ac56874caff4bb39b1f2055bd72b8bb",
        downloadUrl = "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_0.gguf",
        license = "Apache-2.0",
        licenseUrl = "https://huggingface.co/Qwen/Qwen3.5-4B",
        recommendedTier = DeviceTier.POWERFUL,
        languages = "201 languages (fr, en, es…)",
    )

    /** Model embedded in the "full" APK. */
    val DEFAULT = QWEN35_0_8B

    val all: List<CatalogModel> = listOf(QWEN35_0_8B, QWEN35_2B, QWEN35_4B)

    fun recommendedFor(tier: DeviceTier): CatalogModel = all.last { it.recommendedTier <= tier }

    fun findBySha256(sha256: String): CatalogModel? = all.firstOrNull { it.sha256.equals(sha256, ignoreCase = true) }

    fun findById(id: String): CatalogModel? = all.firstOrNull { it.id == id }
}
