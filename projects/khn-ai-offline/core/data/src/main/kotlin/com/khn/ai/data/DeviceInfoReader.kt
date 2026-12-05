package com.khn.ai.data

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.StatFs
import com.khn.ai.core.common.DeviceProfile
import java.io.File

/** Reads the real characteristics of the phone used by the compatibility checks. */
object DeviceInfoReader {

    fun read(context: Context): DeviceProfile {
        val am = context.getSystemService(ActivityManager::class.java)
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val cores = Runtime.getRuntime().availableProcessors()
        return DeviceProfile(
            manufacturer = Build.MANUFACTURER.orEmpty(),
            model = Build.MODEL.orEmpty(),
            sdkInt = Build.VERSION.SDK_INT,
            supportedAbis = Build.SUPPORTED_ABIS.toList(),
            totalRamBytes = mem.totalMem,
            availableRamBytes = mem.availMem,
            isLowRamDevice = am.isLowRamDevice,
            cpuCores = cores,
            performanceCores = performanceCores(cores),
            freeStorageBytes = runCatching { StatFs(context.filesDir.path).availableBytes }.getOrDefault(0L),
        )
    }

    /** Cores running at the highest maximum frequency (the "big" cores); 0 when unreadable. */
    private fun performanceCores(cores: Int): Int {
        val freqs = (0 until cores).mapNotNull { i ->
            runCatching {
                File("/sys/devices/system/cpu/cpu$i/cpufreq/cpuinfo_max_freq").readText().trim().toLong()
            }.getOrNull()
        }
        if (freqs.size != cores || freqs.isEmpty()) return 0
        val max = freqs.max()
        return freqs.count { it == max }
    }
}
