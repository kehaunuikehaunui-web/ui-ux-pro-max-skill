package com.khn.ai.engine

import com.khn.ai.engine.gguf.GgufFormatException
import com.khn.ai.engine.gguf.GgufReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Builds minimal GGUF headers in memory. */
internal class GgufBuilder(private val version: Int = 3) {
    private val kv = ByteArrayOutputStream()
    private var count = 0L

    private fun le(size: Int, block: ByteBuffer.() -> Unit): ByteArray =
        ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN).apply(block).array()

    private fun str(s: String): ByteArray {
        val b = s.toByteArray(Charsets.UTF_8)
        return le(8) { putLong(b.size.toLong()) } + b
    }

    fun string(key: String, value: String) = apply {
        kv.write(str(key)); kv.write(le(4) { putInt(8) }); kv.write(str(value)); count++
    }

    fun u32(key: String, value: Int) = apply {
        kv.write(str(key)); kv.write(le(4) { putInt(4) }); kv.write(le(4) { putInt(value) }); count++
    }

    fun f32(key: String, value: Float) = apply {
        kv.write(str(key)); kv.write(le(4) { putInt(6) }); kv.write(le(4) { putFloat(value) }); count++
    }

    fun stringArray(key: String, values: List<String>) = apply {
        kv.write(str(key)); kv.write(le(4) { putInt(9) }); kv.write(le(4) { putInt(8) })
        kv.write(le(8) { putLong(values.size.toLong()) })
        values.forEach { kv.write(str(it)) }
        count++
    }

    fun intArray(key: String, values: IntArray) = apply {
        kv.write(str(key)); kv.write(le(4) { putInt(9) }); kv.write(le(4) { putInt(5) })
        kv.write(le(8) { putLong(values.size.toLong()) })
        values.forEach { v -> kv.write(le(4) { putInt(v) }) }
        count++
    }

    fun build(magic: String = "GGUF"): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(magic.toByteArray(Charsets.US_ASCII))
        out.write(le(4) { putInt(version) })
        out.write(le(8) { putLong(1) }) // tensor count
        out.write(le(8) { putLong(count) })
        out.write(kv.toByteArray())
        return out.toByteArray()
    }

    companion object {
        fun qwenLike() = GgufBuilder()
            .string("general.architecture", "qwen35")
            .string("general.name", "Test Model")
            .string("general.size_label", "0.8B")
            .u32("general.file_type", 2)
            .u32("qwen35.context_length", 262144)
            .u32("qwen35.block_count", 24)
            .u32("qwen35.embedding_length", 1024)
            .u32("qwen35.attention.head_count", 8)
            .u32("qwen35.attention.head_count_kv", 2)
            .f32("qwen35.rope.freq_base", 1e7f)
            .string("tokenizer.ggml.model", "gpt2")
            .stringArray("tokenizer.ggml.tokens", listOf("a", "b", "<|im_start|>"))
            .intArray("tokenizer.ggml.token_type", intArrayOf(1, 1, 3))
            .string("tokenizer.chat_template", "{% for m in messages %}{{ m.content }}{% endfor %}")
    }
}

class GgufReaderTest {

    @Test
    fun parsesMetadataAndSkipsArrays() {
        val meta = GgufReader.read(ByteArrayInputStream(GgufBuilder.qwenLike().build()))
        assertEquals(3, meta.version)
        assertEquals("qwen35", meta.architecture)
        assertEquals("Test Model", meta.name)
        assertEquals("0.8B", meta.sizeLabel)
        assertEquals("Q4_0", meta.quantization)
        assertEquals(262144L, meta.contextLength)
        assertEquals(24L, meta.blockCount)
        assertEquals(1024L, meta.embeddingLength)
        assertEquals(2L, meta.headCountKv)
        assertEquals("gpt2", meta.tokenizerModel)
        assertTrue(meta.hasChatTemplate)
    }

    @Test(expected = GgufFormatException::class)
    fun rejectsWrongMagic() {
        GgufReader.read(ByteArrayInputStream(GgufBuilder.qwenLike().build(magic = "GGML")))
    }

    @Test(expected = GgufFormatException::class)
    fun rejectsUnsupportedVersion() {
        GgufReader.read(ByteArrayInputStream(GgufBuilder(version = 7).string("general.architecture", "llama").build()))
    }

    @Test(expected = java.io.EOFException::class)
    fun rejectsTruncatedFile() {
        val bytes = GgufBuilder.qwenLike().build()
        GgufReader.read(ByteArrayInputStream(bytes.copyOf(bytes.size - 10)))
    }

    @Test(expected = GgufFormatException::class)
    fun rejectsHostileStringLength() {
        // key length = 2^40
        val header = ByteBuffer.allocate(4 + 4 + 8 + 8 + 8).order(ByteOrder.LITTLE_ENDIAN)
            .put("GGUF".toByteArray()).putInt(3).putLong(0).putLong(1).putLong(1L shl 40).array()
        GgufReader.read(ByteArrayInputStream(header))
    }

    @Test
    fun magicCheck() {
        assertTrue(GgufReader.hasMagic("GGUF....".toByteArray()))
        assertFalse(GgufReader.hasMagic("PK\u0003\u0004".toByteArray()))
    }

    /** Runs only when KHN_TEST_MODEL points to a real GGUF file (done on the dev machine). */
    @Test
    fun readsRealModelWhenAvailable() {
        val path = System.getenv("KHN_TEST_MODEL")
        assumeTrue("KHN_TEST_MODEL not set", !path.isNullOrBlank() && File(path).isFile)
        val meta = File(path!!).inputStream().use { GgufReader.read(it) }
        println("real model: arch=${meta.architecture} name=${meta.name} quant=${meta.quantization} " +
            "layers=${meta.blockCount} embd=${meta.embeddingLength} heads=${meta.headCount}/${meta.headCountKv} " +
            "ctx=${meta.contextLength} template=${meta.chatTemplate?.length}")
        assertTrue(meta.architecture.isNotEmpty())
        assertTrue(meta.hasChatTemplate)
    }
}
