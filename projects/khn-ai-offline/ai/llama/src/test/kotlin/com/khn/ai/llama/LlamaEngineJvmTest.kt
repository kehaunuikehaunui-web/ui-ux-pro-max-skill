package com.khn.ai.llama

import androidx.test.core.app.ApplicationProvider
import com.khn.ai.engine.ChatRole
import com.khn.ai.engine.ChatTurn
import com.khn.ai.engine.EngineState
import com.khn.ai.engine.GenerationEvent
import com.khn.ai.engine.GenerationRequest
import com.khn.ai.engine.ModelLoadConfig
import com.khn.ai.engine.SamplingConfig
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/**
 * End-to-end check of the Kotlin engine + JNI bridge + llama.cpp with a real model, on the build
 * machine (x86-64 host build of libkhn_llama.so). Skipped unless KHN_HOST_JNI_DIR and
 * KHN_TEST_MODEL are set. The Android (arm64) build uses the same Kotlin and C++ sources.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class LlamaEngineJvmTest {

    private fun prerequisites(): String? {
        val model = System.getenv("KHN_TEST_MODEL") ?: return null
        val libDir = System.getProperty("java.library.path").orEmpty().split(File.pathSeparator)
        if (libDir.none { File(it, "libkhn_llama.so").isFile }) return null
        return model.takeIf { File(it).isFile }
    }

    private fun request(text: String, maxTokens: Int) = GenerationRequest(
        messages = listOf(
            ChatTurn(ChatRole.SYSTEM, "Tu es un assistant concis. Réponds en français."),
            ChatTurn(ChatRole.USER, text),
        ),
        maxTokens = maxTokens,
        sampling = SamplingConfig(temperature = 0f),
    )

    @Test
    fun realGenerationThroughJni() = runBlocking {
        val model = prerequisites()
        assumeTrue("host JNI library or model missing", model != null)
        val engine = LlamaEngine(ApplicationProvider.getApplicationContext())

        val info = engine.load(ModelLoadConfig(model!!, "test", contextSize = 1024, threads = 4, batchThreads = 4)).getOrThrow()
        assertEquals("qwen35", info.architecture)
        assertEquals(1024, info.contextSize)
        assertTrue(engine.state.value is EngineState.Ready)

        // 1. Streaming: the pieces rebuild exactly the final text (UTF-8 and emoji included).
        val events = withTimeout(120_000) { engine.generate(request("Dis bonjour avec un emoji 👋", 24)).toList() }
        val completed = events.last() as GenerationEvent.Completed
        assertTrue(completed.result.error, completed.result.ok)
        val streamed = events.filterIsInstance<GenerationEvent.Piece>().filter { !it.reasoning }.joinToString("") { it.text }
        assertEquals(completed.result.content, streamed)
        assertTrue(completed.result.generatedTokens in 1..24)
        println("JNI answer: ${completed.result.content.trim()}")

        // 2. Stopping the collector (screen closed / stop button) stops the native loop...
        val firstPieces = withTimeout(120_000) {
            engine.generate(request("Raconte une longue histoire sur la mer.", 400)).filterIsInstance<GenerationEvent.Piece>().take(3).toList()
        }
        assertEquals(3, firstPieces.size)
        withTimeout(60_000) { engine.state.first { it is EngineState.Ready } }

        // ...and the engine stays usable afterwards.
        val again = withTimeout(120_000) { engine.generate(request("Combien font 2 + 2 ?", 16)).toList() }
        assertTrue((again.last() as GenerationEvent.Completed).result.ok)

        // 3. Explicit cancel() (stop button) ends with a "cancelled" result, not an error.
        val events2 = mutableListOf<GenerationEvent>()
        withTimeout(120_000) {
            engine.generate(request("Écris un poème de vingt lignes.", 400)).collect { e ->
                events2 += e
                if (events2.size == 2) engine.cancel()
            }
        }
        val last = events2.last() as GenerationEvent.Completed
        assertTrue(last.result.ok)
        assertEquals("cancelled", last.result.stopReason)

        engine.unload()
        assertEquals(EngineState.Idle, engine.state.value)
    }
}
