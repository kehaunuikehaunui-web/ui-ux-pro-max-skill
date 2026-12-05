package com.khn.ai.engine.model

import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.core.common.DeviceTier
import com.khn.ai.engine.gguf.GgufMetadata

enum class Verdict { COMPATIBLE, RISKY, INCOMPATIBLE }

/** Reasons are codes, translated by the UI (fr / en / es). */
sealed interface CompatibilityIssue {
    val blocking: Boolean

    data object NotGguf : CompatibilityIssue { override val blocking = true }
    data object Arm64Required : CompatibilityIssue { override val blocking = true }
    data class UnknownArchitecture(val architecture: String) : CompatibilityIssue { override val blocking = true }
    data class NotAChatModel(val architecture: String) : CompatibilityIssue { override val blocking = true }
    data class NotEnoughMemory(val requiredBytes: Long, val budgetBytes: Long) : CompatibilityIssue {
        override val blocking = true
    }
    data class TightMemory(val requiredBytes: Long, val budgetBytes: Long) : CompatibilityIssue {
        override val blocking = false
    }
    data class NotEnoughStorage(val requiredBytes: Long, val freeBytes: Long) : CompatibilityIssue {
        override val blocking = true
    }
    data class SlowOnThisDevice(val parameterLabel: String) : CompatibilityIssue { override val blocking = false }
    data object NoChatTemplate : CompatibilityIssue { override val blocking = false }
}

data class CompatibilityReport(
    val verdict: Verdict,
    val issues: List<CompatibilityIssue>,
    val estimatedMemoryBytes: Long,
    val memoryBudgetBytes: Long,
)

/**
 * Decides, before activation, whether a model can run on this device. The estimate is
 * deliberately conservative: weights (memory-mapped, all touched during inference) + KV cache +
 * fixed runtime overhead. A real load + test generation is still performed afterwards.
 */
object CompatibilityChecker {
    private const val RUNTIME_OVERHEAD_BYTES = 280L * DeviceProfile.MIB

    fun estimateMemoryBytes(meta: GgufMetadata, fileSizeBytes: Long, contextSize: Int): Long {
        val layers = meta.blockCount ?: 32
        val embd = meta.embeddingLength ?: 4096
        val heads = (meta.headCount ?: 32).coerceAtLeast(1)
        val kvHeads = (meta.headCountKv ?: heads).coerceAtLeast(1)
        val kvDim = embd * kvHeads / heads
        // K and V, f16 (2 bytes). Hybrid models (attention on a subset of layers) are overestimated.
        val kvCache = 2L * layers * contextSize * kvDim * 2L
        val computeBuffer = contextSize.toLong() * embd * 4L / 8L
        return fileSizeBytes + kvCache + computeBuffer + RUNTIME_OVERHEAD_BYTES
    }

    /**
     * @param meta null when the file could not be parsed as GGUF.
     * @param needsStorageCopy true when the file still has to be copied into app storage.
     */
    fun check(
        meta: GgufMetadata?,
        fileSizeBytes: Long,
        device: DeviceProfile,
        contextSize: Int,
        needsStorageCopy: Boolean,
    ): CompatibilityReport {
        val issues = mutableListOf<CompatibilityIssue>()
        val budget = device.modelMemoryBudgetBytes
        if (meta == null) {
            issues += CompatibilityIssue.NotGguf
            return CompatibilityReport(Verdict.INCOMPATIBLE, issues, 0, budget)
        }
        if (!device.supportsArm64 && device.supportedAbis.none { it == "x86_64" }) {
            issues += CompatibilityIssue.Arm64Required
        }
        val arch = meta.architecture
        when {
            !SupportedArchitectures.isKnown(arch) -> issues += CompatibilityIssue.UnknownArchitecture(arch)
            !SupportedArchitectures.isChatCapable(arch) -> issues += CompatibilityIssue.NotAChatModel(arch)
        }
        val required = estimateMemoryBytes(meta, fileSizeBytes, contextSize)
        when {
            required > budget * 5 / 4 -> issues += CompatibilityIssue.NotEnoughMemory(required, budget)
            required > budget * 85 / 100 -> issues += CompatibilityIssue.TightMemory(required, budget)
        }
        if (needsStorageCopy) {
            val margin = 200L * DeviceProfile.MIB
            if (fileSizeBytes + margin > device.freeStorageBytes) {
                issues += CompatibilityIssue.NotEnoughStorage(fileSizeBytes + margin, device.freeStorageBytes)
            }
        }
        val billions = fileSizeBytes / (600.0 * DeviceProfile.MIB) // ~0.6 GB per billion params at Q4
        val slow = when (device.tier) {
            DeviceTier.MODEST -> billions > 1.6
            DeviceTier.INTERMEDIATE -> billions > 3.5
            DeviceTier.POWERFUL -> billions > 9.0
        }
        if (slow) issues += CompatibilityIssue.SlowOnThisDevice(meta.sizeLabel ?: String.format("%.1fB", billions))
        if (!meta.hasChatTemplate) issues += CompatibilityIssue.NoChatTemplate

        val verdict = when {
            issues.any { it.blocking } -> Verdict.INCOMPATIBLE
            issues.any { it is CompatibilityIssue.TightMemory || it is CompatibilityIssue.SlowOnThisDevice } -> Verdict.RISKY
            else -> Verdict.COMPATIBLE
        }
        return CompatibilityReport(verdict, issues, required, budget)
    }
}
