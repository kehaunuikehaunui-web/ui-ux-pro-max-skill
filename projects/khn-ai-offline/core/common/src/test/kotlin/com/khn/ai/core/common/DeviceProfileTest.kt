package com.khn.ai.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

class DeviceProfileTest {

    private fun profile(totalGiB: Double, cores: Int = 8, perf: Int = 2) = DeviceProfile(
        manufacturer = "samsung",
        model = "SM-A055F",
        sdkInt = 34,
        supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
        totalRamBytes = (totalGiB * DeviceProfile.GIB).toLong(),
        availableRamBytes = (totalGiB * 0.4 * DeviceProfile.GIB).toLong(),
        isLowRamDevice = false,
        cpuCores = cores,
        performanceCores = perf,
        freeStorageBytes = 20L * DeviceProfile.GIB,
    )

    @Test
    fun galaxyA05VariantsMapToExpectedTiers() {
        assertEquals(DeviceTier.MODEST, profile(3.7).tier)       // "4 GB" A05
        assertEquals(DeviceTier.INTERMEDIATE, profile(5.6).tier) // "6 GB" A05
        assertEquals(DeviceTier.POWERFUL, profile(7.5).tier)     // "8 GB" phone
    }

    @Test
    fun memoryBudgetKeepsRoomForTheSystem() {
        val a05 = profile(3.7)
        val budget = a05.modelMemoryBudgetBytes
        assertTrue("budget must stay under total - 2 GB", budget <= a05.totalRamBytes - DeviceProfile.SYSTEM_RESERVE_BYTES)
        assertTrue("an 0.8B Q4 model (~0.9 GB with cache) must fit on a 4 GB A05", budget >= 1_000L * DeviceProfile.MIB)
    }

    @Test
    fun bigLittleSocUsesFewThreads() {
        // Helio G85: 2 x A75 + 6 x A55
        assertEquals(4, profile(3.7, cores = 8, perf = 2).recommendedThreads())
        assertEquals(2, profile(3.7, cores = 2, perf = 2).recommendedThreads())
    }

    @Test
    fun formatsBytesPerLocale() {
        assertEquals("537 Mo", Formatters.bytes(563_036_064, Locale.FRENCH))
        assertEquals("1.1 GB", Formatters.bytes(1_214_873_856, Locale.ENGLISH))
    }
}
