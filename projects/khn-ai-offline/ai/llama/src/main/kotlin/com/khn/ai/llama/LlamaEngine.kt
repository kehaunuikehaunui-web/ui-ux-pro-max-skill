package com.khn.ai.llama

import android.content.Context
import android.util.Log
import com.khn.ai.engine.EngineState
import com.khn.ai.engine.GenerationEvent
import com.khn.ai.engine.GenerationRequest
import com.khn.ai.engine.GenerationResult
import com.khn.ai.engine.LlmEngine
import com.khn.ai.engine.LoadedModelInfo
import com.khn.ai.engine.ModelLoadConfig
import kotlinx.coroutines.ExecutorCoroutineDispatcher
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * [LlmEngine] backed by llama.cpp through JNI. Every native call runs on one dedicated thread, so
 * loading, generation and unloading never overlap; only [cancel] crosses threads (atomic flag).
 */
class LlamaEngine(context: Context) : LlmEngine {

    private val appContext = context.applicationContext
    private val dispatcher: ExecutorCoroutineDispatcher =
        Executors.newSingleThreadExecutor { r -> Thread(r, "khn-llm").apply { priority = Thread.NORM_PRIORITY + 1 } }
            .asCoroutineDispatcher()
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val _state = MutableStateFlow<EngineState>(EngineState.Idle)
    override val state: StateFlow<EngineState> = _state.asStateFlow()

    private var handle: Long = 0
    private var currentInfo: LoadedModelInfo? = null
    private val initialized = AtomicBoolean(false)

    private fun ensureNative() {
        if (initialized.get()) return
        LlamaNative.ensureLoaded()
        // The CPU backend variants (libggml-cpu-android_armv8.x.so) live next to the other libraries.
        val libDir = appContext.applicationInfo.nativeLibraryDir ?: ""
        LlamaNative.nativeBackendInit(libDir.toByteArray(Charsets.UTF_8))
        handle = LlamaNative.nativeCreate()
        check(handle != 0L) { "native engine allocation failed" }
        initialized.set(true)
        Log.i(TAG, "llama.cpp ready: ${systemInfoUnsafe()}")
    }

    private fun systemInfoUnsafe(): String = String(LlamaNative.nativeSystemInfo(), Charsets.UTF_8)

    override fun systemInfo(): String = if (initialized.get()) systemInfoUnsafe() else ""

    override suspend fun load(config: ModelLoadConfig): Result<LoadedModelInfo> = withContext(dispatcher) {
        runCatching {
            ensureNative()
            val file = File(config.path)
            require(file.isFile && file.canRead()) { "model file not found: ${file.name}" }
            _state.value = EngineState.Loading(config.displayName)
            currentInfo = null
            val params = buildJsonObject {
                put("model_path", file.absolutePath)
                put("n_ctx", config.contextSize)
                put("n_threads", config.threads)
                put("n_threads_batch", config.batchThreads)
                put("n_batch", config.batchSize)
                put("use_mmap", config.useMmap)
            }
            val error = String(LlamaNative.nativeLoad(handle, params.toString().toByteArray(Charsets.UTF_8)), Charsets.UTF_8)
            if (error.isNotEmpty()) throw IllegalStateException(error)
            val info = json.decodeFromString<LoadedModelInfo>(String(LlamaNative.nativeModelInfo(handle), Charsets.UTF_8))
            currentInfo = info
            _state.value = EngineState.Ready(info)
            info
        }.onFailure { e ->
            Log.e(TAG, "load failed", e)
            _state.value = EngineState.Failed(e.message ?: e.javaClass.simpleName)
        }
    }

    override suspend fun unload() = withContext(dispatcher) {
        if (initialized.get()) LlamaNative.nativeUnload(handle)
        currentInfo = null
        _state.value = EngineState.Idle
    }

    override fun cancel() {
        if (initialized.get()) LlamaNative.nativeCancel(handle)
    }

    override suspend fun resetCache() = withContext(dispatcher) {
        if (initialized.get()) LlamaNative.nativeResetCache(handle)
    }

    override fun generate(request: GenerationRequest): Flow<GenerationEvent> = callbackFlow {
        val stopped = AtomicBoolean(false)
        val finished = AtomicBoolean(false)
        launch(dispatcher) {
            val info = currentInfo
            if (!initialized.get() || info == null) {
                trySend(GenerationEvent.Failed("no model loaded"))
                close()
                return@launch
            }
            _state.value = EngineState.Generating(info)
            try {
                val body = buildJsonObject {
                    put("messages", JsonArray(request.messages.map { turn ->
                        JsonObject(mapOf("role" to JsonPrimitive(turn.role.wire), "content" to JsonPrimitive(turn.content)))
                    }))
                    put("enable_thinking", request.enableThinking)
                    put("max_tokens", request.maxTokens)
                    put("sampling", json.encodeToJsonElement(request.sampling))
                }
                val listener = PieceListener { bytes, reasoning ->
                    if (stopped.get()) return@PieceListener false
                    val result = trySend(GenerationEvent.Piece(String(bytes, Charsets.UTF_8), reasoning))
                    !result.isClosed
                }
                val raw = LlamaNative.nativeGenerate(handle, body.toString().toByteArray(Charsets.UTF_8), listener)
                val result = json.decodeFromString<GenerationResult>(String(raw, Charsets.UTF_8))
                if (result.ok) {
                    trySend(GenerationEvent.Completed(result))
                } else {
                    trySend(GenerationEvent.Failed(result.error.ifEmpty { "generation failed" }))
                }
            } catch (e: Exception) {
                Log.e(TAG, "generation failed", e)
                trySend(GenerationEvent.Failed(e.message ?: e.javaClass.simpleName))
            } finally {
                finished.set(true)
                _state.value = currentInfo?.let { EngineState.Ready(it) } ?: EngineState.Idle
                close()
            }
        }
        awaitClose {
            // Collector cancelled (screen closed, stop button...): stop the native loop too.
            // The worker is blocked in native code, so the coroutine cancellation alone is not enough.
            if (!finished.get()) {
                stopped.set(true)
                cancel()
            }
        }
    }

    companion object {
        private const val TAG = "KhnLlamaEngine"
    }
}
