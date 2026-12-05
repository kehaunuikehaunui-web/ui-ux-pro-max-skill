package com.khn.ai.engine

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * The single local language model of KHN AI. Exactly one model is loaded at a time; every agent
 * and feature shares it (see docs/ARCHITECTURE.md).
 */
interface LlmEngine {
    val state: StateFlow<EngineState>

    /** Loads (or replaces) the model. Never call from the main thread. */
    suspend fun load(config: ModelLoadConfig): Result<LoadedModelInfo>

    suspend fun unload()

    /**
     * Streams the answer. Cancelling the collector stops the native generation as well.
     * The flow always ends with [GenerationEvent.Completed] or [GenerationEvent.Failed].
     */
    fun generate(request: GenerationRequest): Flow<GenerationEvent>

    /** Asks the running generation to stop as soon as possible (thread-safe). */
    fun cancel()

    /** Forgets the cached prompt (e.g. when another conversation is opened). */
    suspend fun resetCache()

    /** CPU features detected by the inference library (for diagnostics). */
    fun systemInfo(): String
}

sealed interface EngineState {
    data object Idle : EngineState
    data class Loading(val modelName: String) : EngineState
    data class Ready(val info: LoadedModelInfo) : EngineState
    data class Generating(val info: LoadedModelInfo) : EngineState
    data class Failed(val message: String) : EngineState
}

data class ModelLoadConfig(
    val path: String,
    val displayName: String,
    val contextSize: Int,
    val threads: Int,
    val batchThreads: Int,
    val batchSize: Int = 256,
    val useMmap: Boolean = true,
)

@Serializable
data class LoadedModelInfo(
    val description: String = "",
    val name: String = "",
    val architecture: String = "",
    @SerialName("size_bytes") val sizeBytes: Long = 0,
    @SerialName("n_params") val parameters: Long = 0,
    @SerialName("n_ctx_train") val trainedContext: Int = 0,
    @SerialName("n_ctx") val contextSize: Int = 0,
    @SerialName("is_recurrent") val recurrent: Boolean = false,
    @SerialName("is_hybrid") val hybrid: Boolean = false,
    @SerialName("has_chat_template") val hasChatTemplate: Boolean = false,
    @SerialName("supports_thinking") val supportsThinking: Boolean = false,
    @SerialName("n_threads") val threads: Int = 0,
    @SerialName("n_threads_batch") val batchThreads: Int = 0,
)

enum class ChatRole(val wire: String) { SYSTEM("system"), USER("user"), ASSISTANT("assistant") }

data class ChatTurn(val role: ChatRole, val content: String)

@Serializable
data class SamplingConfig(
    val temperature: Float = 0.7f,
    @SerialName("top_k") val topK: Int = 20,
    @SerialName("top_p") val topP: Float = 0.8f,
    @SerialName("min_p") val minP: Float = 0.0f,
    @SerialName("repeat_penalty") val repeatPenalty: Float = 1.05f,
    @SerialName("repeat_last_n") val repeatLastN: Int = 64,
    @SerialName("presence_penalty") val presencePenalty: Float = 0.0f,
)

data class GenerationRequest(
    val messages: List<ChatTurn>,
    val enableThinking: Boolean = false,
    val maxTokens: Int = 512,
    val sampling: SamplingConfig = SamplingConfig(),
)

sealed interface GenerationEvent {
    /** A piece of text; [reasoning] is true for the model's "thinking" channel. */
    data class Piece(val text: String, val reasoning: Boolean) : GenerationEvent
    data class Completed(val result: GenerationResult) : GenerationEvent
    data class Failed(val message: String) : GenerationEvent
}

@Serializable
data class GenerationResult(
    val ok: Boolean = false,
    val error: String = "",
    @SerialName("stop_reason") val stopReason: String = "",
    val content: String = "",
    val reasoning: String = "",
    @SerialName("prompt_tokens") val promptTokens: Int = 0,
    @SerialName("reused_tokens") val reusedTokens: Int = 0,
    @SerialName("generated_tokens") val generatedTokens: Int = 0,
    @SerialName("dropped_messages") val droppedMessages: Int = 0,
    @SerialName("prompt_ms") val promptMs: Double = 0.0,
    @SerialName("generation_ms") val generationMs: Double = 0.0,
    @SerialName("template_fallback") val templateFallback: Boolean = false,
) {
    val cancelled: Boolean get() = stopReason == STOP_CANCELLED
    val truncated: Boolean get() = stopReason == STOP_LENGTH || stopReason == STOP_CONTEXT_FULL

    companion object {
        const val STOP_EOS = "eos"
        const val STOP_LENGTH = "length"
        const val STOP_CANCELLED = "cancelled"
        const val STOP_CONTEXT_FULL = "context_full"
        const val STOP_ERROR = "error"
    }
}
