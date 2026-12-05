package com.khn.ai.engine.gguf

import java.io.BufferedInputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream

/** Metadata of a GGUF file needed to judge compatibility before loading it. */
data class GgufMetadata(
    val version: Int,
    val tensorCount: Long,
    val architecture: String,
    val name: String?,
    val sizeLabel: String?,
    val license: String?,
    val fileType: Int?,
    val contextLength: Long?,
    val blockCount: Long?,
    val embeddingLength: Long?,
    val headCount: Long?,
    val headCountKv: Long?,
    val chatTemplate: String?,
    val tokenizerModel: String?,
) {
    val hasChatTemplate: Boolean get() = !chatTemplate.isNullOrBlank()

    /** Quantization label derived from general.file_type (llama_ftype). */
    val quantization: String? get() = fileType?.let { FILE_TYPES[it] }

    companion object {
        // Subset of llama_ftype values (include/llama.h).
        val FILE_TYPES = mapOf(
            0 to "F32", 1 to "F16", 2 to "Q4_0", 3 to "Q4_1", 7 to "Q8_0", 8 to "Q5_0", 9 to "Q5_1",
            10 to "Q2_K", 11 to "Q3_K_S", 12 to "Q3_K_M", 13 to "Q3_K_L", 14 to "Q4_K_S", 15 to "Q4_K_M",
            16 to "Q5_K_S", 17 to "Q5_K_M", 18 to "Q6_K", 19 to "IQ2_XXS", 20 to "IQ2_XS", 21 to "Q2_K_S",
            22 to "IQ3_XS", 23 to "IQ3_XXS", 24 to "IQ1_S", 25 to "IQ4_NL", 26 to "IQ3_S", 27 to "IQ3_M",
            28 to "IQ2_S", 29 to "IQ2_M", 30 to "IQ4_XS", 31 to "IQ1_M", 32 to "BF16", 36 to "TQ1_0",
            37 to "TQ2_0", 38 to "MXFP4",
        )
    }
}

class GgufFormatException(message: String) : IOException(message)

/**
 * Streaming parser for the GGUF header (magic, version, key/value metadata). Tensor data is never
 * read. Hard limits protect against malformed or hostile files (huge lengths, endless arrays).
 */
object GgufReader {
    private const val MAGIC = 0x46554747 // "GGUF" little-endian
    private const val MAX_KV = 100_000L
    private const val MAX_STRING = 16L * 1024 * 1024
    private const val MAX_ARRAY = 50_000_000L
    private const val MAX_TEMPLATE = 512 * 1024

    private const val T_UINT8 = 0
    private const val T_INT8 = 1
    private const val T_UINT16 = 2
    private const val T_INT16 = 3
    private const val T_UINT32 = 4
    private const val T_INT32 = 5
    private const val T_FLOAT32 = 6
    private const val T_BOOL = 7
    private const val T_STRING = 8
    private const val T_ARRAY = 9
    private const val T_UINT64 = 10
    private const val T_INT64 = 11
    private const val T_FLOAT64 = 12

    /** Quick check of the first 4 bytes. */
    fun hasMagic(header: ByteArray): Boolean =
        header.size >= 4 && header[0] == 'G'.code.toByte() && header[1] == 'G'.code.toByte() &&
            header[2] == 'U'.code.toByte() && header[3] == 'F'.code.toByte()

    fun read(input: InputStream): GgufMetadata {
        val r = LeReader(if (input is BufferedInputStream) input else BufferedInputStream(input, 64 * 1024))
        val magic = r.u32().toInt()
        if (magic != MAGIC) throw GgufFormatException("not a GGUF file")
        val version = r.u32().toInt()
        if (version < 2 || version > 3) throw GgufFormatException("unsupported GGUF version $version")
        val tensorCount = r.u64()
        val kvCount = r.u64()
        if (kvCount < 0 || kvCount > MAX_KV) throw GgufFormatException("invalid metadata count $kvCount")
        if (tensorCount < 0 || tensorCount > 10_000_000) throw GgufFormatException("invalid tensor count $tensorCount")

        val strings = HashMap<String, String>()
        val numbers = HashMap<String, Long>()
        for (i in 0 until kvCount) {
            val key = r.string(4096)
            val type = r.u32().toInt()
            when (type) {
                T_STRING -> {
                    val keep = key == "tokenizer.chat_template" || key.startsWith("general.") ||
                        key == "tokenizer.ggml.model"
                    if (keep) {
                        val limit = if (key == "tokenizer.chat_template") MAX_TEMPLATE.toLong() else 4096L
                        strings[key] = r.stringOrSkip(limit)
                    } else {
                        r.skipString()
                    }
                }
                T_ARRAY -> r.skipArray()
                else -> {
                    val v = r.scalar(type)
                    if (v != null) numbers[key] = v
                }
            }
        }

        val arch = strings["general.architecture"] ?: throw GgufFormatException("general.architecture missing")
        fun n(suffix: String) = numbers["$arch.$suffix"]
        return GgufMetadata(
            version = version,
            tensorCount = tensorCount,
            architecture = arch,
            name = strings["general.name"],
            sizeLabel = strings["general.size_label"],
            license = strings["general.license"],
            fileType = numbers["general.file_type"]?.toInt(),
            contextLength = n("context_length"),
            blockCount = n("block_count"),
            embeddingLength = n("embedding_length"),
            headCount = n("attention.head_count"),
            headCountKv = n("attention.head_count_kv"),
            chatTemplate = strings["tokenizer.chat_template"]?.takeIf { it.isNotEmpty() },
            tokenizerModel = strings["tokenizer.ggml.model"],
        )
    }

    private class LeReader(private val input: InputStream) {
        private val buf = ByteArray(8)

        private fun fill(n: Int) {
            var off = 0
            while (off < n) {
                val r = input.read(buf, off, n - off)
                if (r < 0) throw EOFException("truncated GGUF header")
                off += r
            }
        }

        fun u8(): Int { fill(1); return buf[0].toInt() and 0xFF }
        fun u16(): Int { fill(2); return (buf[0].toInt() and 0xFF) or ((buf[1].toInt() and 0xFF) shl 8) }
        fun u32(): Long {
            fill(4)
            return (buf[0].toLong() and 0xFF) or ((buf[1].toLong() and 0xFF) shl 8) or
                ((buf[2].toLong() and 0xFF) shl 16) or ((buf[3].toLong() and 0xFF) shl 24)
        }
        fun u64(): Long {
            fill(8)
            var v = 0L
            for (i in 7 downTo 0) v = (v shl 8) or (buf[i].toLong() and 0xFF)
            return v
        }

        fun skip(n: Long) {
            var left = n
            while (left > 0) {
                val s = input.skip(left)
                if (s > 0) {
                    left -= s
                } else {
                    if (input.read() < 0) throw EOFException("truncated GGUF header")
                    left--
                }
            }
        }

        fun string(limit: Long): String {
            val len = u64()
            if (len < 0 || len > limit) throw GgufFormatException("string too long ($len)")
            val bytes = ByteArray(len.toInt())
            var off = 0
            while (off < bytes.size) {
                val r = input.read(bytes, off, bytes.size - off)
                if (r < 0) throw EOFException("truncated GGUF header")
                off += r
            }
            return String(bytes, Charsets.UTF_8)
        }

        /** Reads a string up to [limit] bytes; longer strings are skipped and returned empty. */
        fun stringOrSkip(limit: Long): String {
            val len = u64()
            if (len < 0 || len > MAX_STRING) throw GgufFormatException("string too long ($len)")
            if (len > limit) {
                skip(len)
                return ""
            }
            val bytes = ByteArray(len.toInt())
            var off = 0
            while (off < bytes.size) {
                val r = input.read(bytes, off, bytes.size - off)
                if (r < 0) throw EOFException("truncated GGUF header")
                off += r
            }
            return String(bytes, Charsets.UTF_8)
        }

        fun skipString() {
            val len = u64()
            if (len < 0 || len > MAX_STRING) throw GgufFormatException("string too long ($len)")
            skip(len)
        }

        fun scalar(type: Int): Long? = when (type) {
            T_UINT8 -> u8().toLong()
            T_INT8 -> u8().toByte().toLong()
            T_UINT16 -> u16().toLong()
            T_INT16 -> u16().toShort().toLong()
            T_UINT32 -> u32()
            T_INT32 -> u32().toInt().toLong()
            T_FLOAT32 -> { u32(); null }
            T_BOOL -> u8().toLong()
            T_UINT64, T_INT64 -> u64()
            T_FLOAT64 -> { u64(); null }
            else -> throw GgufFormatException("unknown metadata type $type")
        }

        fun skipArray() {
            val elemType = u32().toInt()
            val count = u64()
            if (count < 0 || count > MAX_ARRAY) throw GgufFormatException("array too long ($count)")
            val size = when (elemType) {
                T_UINT8, T_INT8, T_BOOL -> 1L
                T_UINT16, T_INT16 -> 2L
                T_UINT32, T_INT32, T_FLOAT32 -> 4L
                T_UINT64, T_INT64, T_FLOAT64 -> 8L
                T_STRING -> -1L
                else -> throw GgufFormatException("unsupported array element type $elemType")
            }
            if (size > 0) {
                skip(size * count)
            } else {
                for (i in 0 until count) skipString()
            }
        }
    }
}
