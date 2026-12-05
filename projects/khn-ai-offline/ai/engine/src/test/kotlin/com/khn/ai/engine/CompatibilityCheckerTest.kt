package com.khn.ai.engine

import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.core.common.DeviceTier
import com.khn.ai.engine.catalog.ModelCatalog
import com.khn.ai.engine.gguf.GgufMetadata
import com.khn.ai.engine.model.CompatibilityChecker
import com.khn.ai.engine.model.CompatibilityIssue
import com.khn.ai.engine.model.SupportedArchitectures
import com.khn.ai.engine.model.Verdict
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CompatibilityCheckerTest {

    private fun device(totalGiB: Double, freeGiB: Double = 20.0) = DeviceProfile(
        manufacturer = "samsung", model = "SM-A055F", sdkInt = 34,
        supportedAbis = listOf("arm64-v8a"),
        totalRamBytes = (totalGiB * DeviceProfile.GIB).toLong(),
        availableRamBytes = (totalGiB * 0.35 * DeviceProfile.GIB).toLong(),
        isLowRamDevice = false, cpuCores = 8, performanceCores = 2,
        freeStorageBytes = (freeGiB * DeviceProfile.GIB).toLong(),
    )

    private fun meta(arch: String, layers: Long, embd: Long, heads: Long, kvHeads: Long, label: String) = GgufMetadata(
        version = 3, tensorCount = 300, architecture = arch, name = label, sizeLabel = label, license = "apache-2.0",
        fileType = 2, contextLength = 262144, blockCount = layers, embeddingLength = embd, headCount = heads,
        headCountKv = kvHeads, chatTemplate = "{{ messages }}", tokenizerModel = "gpt2",
    )

    private val qwen08 = meta("qwen35", 24, 1024, 8, 2, "0.8B")
    private val qwen2 = meta("qwen35", 28, 2048, 16, 4, "2B")
    private val qwen4 = meta("qwen35", 32, 2560, 16, 4, "4B")

    @Test
    fun defaultModelIsCompatibleWithGalaxyA05_4GB() {
        val r = CompatibilityChecker.check(qwen08, ModelCatalog.QWEN35_0_8B.sizeBytes, device(3.7), 2048, true)
        assertEquals(r.issues.toString(), Verdict.COMPATIBLE, r.verdict)
    }

    @Test
    fun twoBillionIsRiskyOn4GBAndFineOn6GB() {
        val on4 = CompatibilityChecker.check(qwen2, ModelCatalog.QWEN35_2B.sizeBytes, device(3.7), 2048, true)
        assertEquals(on4.issues.toString(), Verdict.RISKY, on4.verdict)
        assertTrue(on4.issues.any { it is CompatibilityIssue.TightMemory })
        val on6 = CompatibilityChecker.check(qwen2, ModelCatalog.QWEN35_2B.sizeBytes, device(5.6), 2048, true)
        assertEquals(on6.issues.toString(), Verdict.COMPATIBLE, on6.verdict)
    }

    @Test
    fun fourBillionIsRefusedOn4GB() {
        val r = CompatibilityChecker.check(qwen4, ModelCatalog.QWEN35_4B.sizeBytes, device(3.7), 2048, true)
        assertEquals(Verdict.INCOMPATIBLE, r.verdict)
        assertTrue(r.issues.any { it is CompatibilityIssue.NotEnoughMemory })
    }

    @Test
    fun threeGigabyteModelIsNeverAcceptedOnA05() {
        // The kind of > 3 GB model discussed in the requirements.
        val r = CompatibilityChecker.check(qwen4, 3_300_000_000L, device(5.6), 2048, true)
        assertTrue(r.verdict != Verdict.COMPATIBLE)
    }

    @Test
    fun rejectsEmbeddingModelsAndUnknownArchitectures() {
        val bert = meta("bert", 12, 384, 12, 12, "33M")
        assertEquals(Verdict.INCOMPATIBLE, CompatibilityChecker.check(bert, 40_000_000, device(3.7), 2048, true).verdict)
        val unknown = meta("my-new-arch", 12, 384, 12, 12, "1B")
        val r = CompatibilityChecker.check(unknown, 600_000_000, device(3.7), 2048, true)
        assertTrue(r.issues.any { it is CompatibilityIssue.UnknownArchitecture })
    }

    @Test
    fun rejectsWhenStorageIsMissing() {
        val r = CompatibilityChecker.check(qwen08, ModelCatalog.QWEN35_0_8B.sizeBytes, device(3.7, freeGiB = 0.3), 2048, true)
        assertTrue(r.issues.any { it is CompatibilityIssue.NotEnoughStorage })
        assertEquals(Verdict.INCOMPATIBLE, r.verdict)
    }

    @Test
    fun notGgufIsIncompatible() {
        assertEquals(Verdict.INCOMPATIBLE, CompatibilityChecker.check(null, 10, device(3.7), 2048, true).verdict)
    }

    @Test
    fun catalogRecommendationsFollowTiers() {
        assertEquals(ModelCatalog.QWEN35_0_8B, ModelCatalog.recommendedFor(DeviceTier.MODEST))
        assertEquals(ModelCatalog.QWEN35_2B, ModelCatalog.recommendedFor(DeviceTier.INTERMEDIATE))
        assertEquals(ModelCatalog.QWEN35_4B, ModelCatalog.recommendedFor(DeviceTier.POWERFUL))
        assertTrue(ModelCatalog.all.all { SupportedArchitectures.isChatCapable("qwen35") && it.sha256.length == 64 })
    }
}
