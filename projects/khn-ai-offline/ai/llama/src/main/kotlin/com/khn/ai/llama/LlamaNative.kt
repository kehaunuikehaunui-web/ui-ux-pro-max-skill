package com.khn.ai.llama

/** Receives generated text pieces from native code. Return false to stop the generation. */
fun interface PieceListener {
    fun onPiece(piece: ByteArray, reasoning: Boolean): Boolean
}

/**
 * JNI declarations of libkhn_llama.so (src/main/cpp/khn_jni.cpp). Strings travel as UTF-8 byte
 * arrays (JNI "modified UTF-8" cannot carry emoji). Not thread-safe by itself: [LlamaEngine]
 * confines every call except [nativeCancel] to one thread.
 */
internal object LlamaNative {
    @Volatile
    private var loaded = false

    @Synchronized
    fun ensureLoaded() {
        if (!loaded) {
            System.loadLibrary("khn_llama")
            loaded = true
        }
    }

    external fun nativeBackendInit(backendDir: ByteArray)
    external fun nativeSystemInfo(): ByteArray
    external fun nativeCreate(): Long
    external fun nativeDestroy(handle: Long)
    external fun nativeLoad(handle: Long, paramsJson: ByteArray): ByteArray
    external fun nativeUnload(handle: Long)
    external fun nativeModelInfo(handle: Long): ByteArray
    external fun nativeGenerate(handle: Long, requestJson: ByteArray, listener: PieceListener?): ByteArray
    external fun nativeCancel(handle: Long)
    external fun nativeResetCache(handle: Long)
}
