package com.khn.ai.engine.model

import com.khn.ai.core.common.DeviceProfile
import com.khn.ai.core.common.DeviceTier
import com.khn.ai.engine.SamplingConfig
import kotlinx.serialization.Serializable

/**
 * Per-model settings saved with the installed model (and exported with backups), so that a
 * replaced model can be restored with its last working configuration.
 */
@Serializable
data class ModelRuntimeConfig(
    val contextSize: Int = 2048,
    val threads: Int = 0, // 0 = automatic (DeviceProfile.recommendedThreads)
    val maxTokens: Int = 512,
    val enableThinking: Boolean = false,
    val sampling: SamplingConfig = SamplingConfig(),
) {
    fun resolvedThreads(device: DeviceProfile): Int = if (threads > 0) threads else device.recommendedThreads()

    fun sanitized(): ModelRuntimeConfig = copy(
        contextSize = contextSize.coerceIn(512, 32768),
        threads = threads.coerceIn(0, 16),
        maxTokens = maxTokens.coerceIn(32, 4096),
        sampling = sampling.copy(
            temperature = sampling.temperature.coerceIn(0f, 2f),
            topK = sampling.topK.coerceIn(0, 200),
            topP = sampling.topP.coerceIn(0.05f, 1f),
            minP = sampling.minP.coerceIn(0f, 0.5f),
            repeatPenalty = sampling.repeatPenalty.coerceIn(1f, 1.5f),
        ),
    )

    companion object {
        /** Sensible defaults per device tier (larger context costs memory and prompt time). */
        fun defaultsFor(tier: DeviceTier): ModelRuntimeConfig = when (tier) {
            DeviceTier.MODEST -> ModelRuntimeConfig(contextSize = 2048, maxTokens = 384)
            DeviceTier.INTERMEDIATE -> ModelRuntimeConfig(contextSize = 4096, maxTokens = 512)
            DeviceTier.POWERFUL -> ModelRuntimeConfig(contextSize = 8192, maxTokens = 1024)
        }

        val CONTEXT_CHOICES = listOf(1024, 2048, 4096, 8192)
    }
}
