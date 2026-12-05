# JNI entry points and the callback interface are looked up by name from native code.
-keep class com.khn.ai.llama.LlamaNative { *; }
-keep interface com.khn.ai.llama.PieceListener { *; }
-keep class * implements com.khn.ai.llama.PieceListener { *; }
