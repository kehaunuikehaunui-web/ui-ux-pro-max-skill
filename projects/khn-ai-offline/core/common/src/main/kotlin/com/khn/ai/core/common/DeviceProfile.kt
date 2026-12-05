package com.khn.ai.core.common

/**
 * Hardware facts measured on the device at runtime (never assumed from the model name).
 * Built by the Android layer (ActivityManager, StatFs, /sys/devices/system/cpu) and consumed by
 * pure logic such as the model compatibility checker.
 */
data class DeviceProfile(
    val manufacturer: String,
    val model: String,
    val sdkInt: Int,
    val supportedAbis: List<String>,
    val totalRamBytes: Long,
    val availableRamBytes: Long,
    val isLowRamDevice: Boolean,
    val cpuCores: Int,
    /** Cores whose maximum frequency is the highest (or close to it) on big.LITTLE designs. */
    val performanceCores: Int,
    val freeStorageBytes: Long,
) {
    val tier: DeviceTier get() = DeviceTier.fromTotalRam(totalRamBytes)

    val supportsArm64: Boolean get() = supportedAbis.any { it == "arm64-v8a" }

    /**
     * Memory an app can reasonably use for a language model without the OS killing it.
     * Android and the other apps need roughly 2 GB on small devices; we never plan to use more
     * than 60 % of the total either.
     */
    val modelMemoryBudgetBytes: Long
        get() {
            val afterSystem = totalRamBytes - SYSTEM_RESERVE_BYTES
            val cap = (totalRamBytes * 0.6).toLong()
            return minOf(afterSystem, cap).coerceAtLeast(256L * MIB)
        }

    /**
     * Threads used for token generation: on big.LITTLE SoCs (e.g. Helio G85 = 2 big + 6 little)
     * using every core is slower than using a few, because the slow cores stall the fast ones.
     */
    fun recommendedThreads(): Int {
        val base = when {
            performanceCores >= 4 -> performanceCores
            cpuCores >= 8 -> 4
            else -> cpuCores - 1
        }
        return base.coerceIn(2, 6)
    }

    /** Prompt processing parallelises better: allow a bit more. */
    fun recommendedBatchThreads(): Int = (recommendedThreads() + 1).coerceAtMost(cpuCores.coerceAtLeast(2)).coerceIn(2, 8)

    companion object {
        const val MIB = 1024L * 1024L
        const val GIB = 1024L * MIB
        const val SYSTEM_RESERVE_BYTES = 2200L * MIB
    }
}

/** Compatibility tiers requested for the project: modest / intermediate / powerful devices. */
enum class DeviceTier {
    /** About 4 GB of RAM or less (e.g. Galaxy A05 4 GB): models up to ~1 B parameters. */
    MODEST,

    /** About 6 GB of RAM: models up to ~2-3 B parameters. */
    INTERMEDIATE,

    /** 8 GB of RAM or more: models up to ~4-8 B parameters. */
    POWERFUL;

    companion object {
        // Android reports less than the marketed size (a "4 GB" phone shows ~3.6-3.8 GB,
        // a "6 GB" one ~5.5-5.8 GB, an "8 GB" one ~7.3-7.7 GB).
        fun fromTotalRam(totalRamBytes: Long): DeviceTier = when {
            totalRamBytes < 5L * DeviceProfile.GIB -> MODEST
            totalRamBytes < 7L * DeviceProfile.GIB -> INTERMEDIATE
            else -> POWERFUL
        }
    }
}
