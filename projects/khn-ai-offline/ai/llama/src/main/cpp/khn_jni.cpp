// KHN AI OFFLINE - JNI bridge between Kotlin (com.khn.ai.llama.LlamaNative) and khn::Engine.
// Every entry point catches C++ exceptions: an exception crossing the JNI boundary would
// abort the whole application.
#ifdef __ANDROID__
#include <android/log.h>
#else
// Host build (JVM integration tests on a development machine): log to stderr.
#include <cstdio>
enum { ANDROID_LOG_DEBUG = 3, ANDROID_LOG_INFO = 4, ANDROID_LOG_WARN = 5, ANDROID_LOG_ERROR = 6, ANDROID_LOG_FATAL = 7 };
static int __android_log_write(int, const char * tag, const char * text) { return std::fprintf(stderr, "[%s] %s\n", tag, text); }
#define __android_log_print(prio, tag, ...) (std::fprintf(stderr, "[%s] ", tag), std::fprintf(stderr, __VA_ARGS__), std::fprintf(stderr, "\n"))
#endif
#include <jni.h>

#include <nlohmann/json.hpp>

#include <string>

#include "khn_engine.h"
#include "llama.h"

namespace {

constexpr const char * TAG = "KhnLlama";
using json = nlohmann::ordered_json;

void log_callback(ggml_log_level level, const char * text, void * /*user_data*/) {
    int prio = ANDROID_LOG_DEBUG;
    switch (level) {
        case GGML_LOG_LEVEL_ERROR: prio = ANDROID_LOG_ERROR; break;
        case GGML_LOG_LEVEL_WARN:  prio = ANDROID_LOG_WARN;  break;
        case GGML_LOG_LEVEL_INFO:  prio = ANDROID_LOG_INFO;  break;
        default:                   prio = ANDROID_LOG_DEBUG; break;
    }
    __android_log_write(prio, TAG, text);
}

void abort_logger(const char * message) {
    __android_log_print(ANDROID_LOG_FATAL, TAG, "ggml abort: %s", message != nullptr ? message : "(null)");
}

std::string to_string(JNIEnv * env, jbyteArray bytes) {
    if (bytes == nullptr) {
        return std::string();
    }
    const jsize len = env->GetArrayLength(bytes);
    std::string out(static_cast<size_t>(len), '\0');
    if (len > 0) {
        env->GetByteArrayRegion(bytes, 0, len, reinterpret_cast<jbyte *>(&out[0]));
    }
    return out;
}

// Strings are exchanged as UTF-8 byte arrays: NewStringUTF expects "modified UTF-8" and
// rejects 4-byte sequences such as emoji.
jbyteArray to_bytes(JNIEnv * env, const std::string & s) {
    jbyteArray arr = env->NewByteArray(static_cast<jsize>(s.size()));
    if (arr != nullptr && !s.empty()) {
        env->SetByteArrayRegion(arr, 0, static_cast<jsize>(s.size()), reinterpret_cast<const jbyte *>(s.data()));
    }
    return arr;
}

khn::Engine * engine_from(jlong handle) {
    return reinterpret_cast<khn::Engine *>(handle);
}

json error_json(const std::string & message) {
    json j;
    j["ok"] = false;
    j["error"] = message;
    j["stop_reason"] = "error";
    return j;
}

} // namespace

extern "C" {

JNIEXPORT void JNICALL Java_com_khn_ai_llama_LlamaNative_nativeBackendInit(JNIEnv * env, jobject /*thiz*/,
                                                                         jbyteArray backend_dir) {
    try {
        llama_log_set(log_callback, nullptr);
        ggml_set_abort_callback(abort_logger);
        khn::Engine::backend_init(to_string(env, backend_dir));
    } catch (const std::exception & e) {
        __android_log_print(ANDROID_LOG_ERROR, TAG, "backend init failed: %s", e.what());
    } catch (...) {
        __android_log_write(ANDROID_LOG_ERROR, TAG, "backend init failed");
    }
}

JNIEXPORT jbyteArray JNICALL Java_com_khn_ai_llama_LlamaNative_nativeSystemInfo(JNIEnv * env, jobject /*thiz*/) {
    try {
        return to_bytes(env, khn::Engine::system_info());
    } catch (...) {
        return to_bytes(env, std::string());
    }
}

JNIEXPORT jlong JNICALL Java_com_khn_ai_llama_LlamaNative_nativeCreate(JNIEnv * /*env*/, jobject /*thiz*/) {
    try {
        return reinterpret_cast<jlong>(new khn::Engine());
    } catch (...) {
        return 0;
    }
}

JNIEXPORT void JNICALL Java_com_khn_ai_llama_LlamaNative_nativeDestroy(JNIEnv * /*env*/, jobject /*thiz*/,
                                                                     jlong handle) {
    try {
        delete engine_from(handle);
    } catch (...) {
        __android_log_write(ANDROID_LOG_ERROR, TAG, "destroy failed");
    }
}

JNIEXPORT jbyteArray JNICALL Java_com_khn_ai_llama_LlamaNative_nativeLoad(JNIEnv * env, jobject /*thiz*/, jlong handle,
                                                                        jbyteArray params_json) {
    try {
        khn::Engine * engine = engine_from(handle);
        if (engine == nullptr) {
            return to_bytes(env, "engine not created");
        }
        const json p = json::parse(to_string(env, params_json));
        khn::LoadParams lp;
        lp.model_path = p.at("model_path").get<std::string>();
        lp.n_ctx = p.value("n_ctx", lp.n_ctx);
        lp.n_threads = p.value("n_threads", lp.n_threads);
        lp.n_threads_batch = p.value("n_threads_batch", lp.n_threads_batch);
        lp.n_batch = p.value("n_batch", lp.n_batch);
        lp.use_mmap = p.value("use_mmap", lp.use_mmap);
        return to_bytes(env, engine->load(lp));
    } catch (const std::exception & e) {
        return to_bytes(env, std::string("load failed: ") + e.what());
    } catch (...) {
        return to_bytes(env, "load failed");
    }
}

JNIEXPORT void JNICALL Java_com_khn_ai_llama_LlamaNative_nativeUnload(JNIEnv * /*env*/, jobject /*thiz*/,
                                                                    jlong handle) {
    try {
        if (khn::Engine * engine = engine_from(handle)) {
            engine->unload();
        }
    } catch (...) {
        __android_log_write(ANDROID_LOG_ERROR, TAG, "unload failed");
    }
}

JNIEXPORT jbyteArray JNICALL Java_com_khn_ai_llama_LlamaNative_nativeModelInfo(JNIEnv * env, jobject /*thiz*/,
                                                                             jlong handle) {
    try {
        khn::Engine * engine = engine_from(handle);
        return to_bytes(env, engine != nullptr ? engine->model_info_json() : "{}");
    } catch (...) {
        return to_bytes(env, "{}");
    }
}

JNIEXPORT void JNICALL Java_com_khn_ai_llama_LlamaNative_nativeCancel(JNIEnv * /*env*/, jobject /*thiz*/,
                                                                    jlong handle) {
    if (khn::Engine * engine = engine_from(handle)) {
        engine->cancel();
    }
}

JNIEXPORT void JNICALL Java_com_khn_ai_llama_LlamaNative_nativeResetCache(JNIEnv * /*env*/, jobject /*thiz*/,
                                                                        jlong handle) {
    try {
        if (khn::Engine * engine = engine_from(handle)) {
            engine->reset_cache();
        }
    } catch (...) {
        __android_log_write(ANDROID_LOG_ERROR, TAG, "reset cache failed");
    }
}

JNIEXPORT jbyteArray JNICALL Java_com_khn_ai_llama_LlamaNative_nativeGenerate(JNIEnv * env, jobject /*thiz*/,
                                                                            jlong handle, jbyteArray request_json,
                                                                            jobject listener) {
    try {
        khn::Engine * engine = engine_from(handle);
        if (engine == nullptr) {
            return to_bytes(env, error_json("engine not created").dump());
        }
        const json r = json::parse(to_string(env, request_json));
        khn::GenerateRequest req;
        for (const auto & m : r.at("messages")) {
            req.messages.push_back({m.at("role").get<std::string>(), m.at("content").get<std::string>()});
        }
        req.enable_thinking = r.value("enable_thinking", false);
        req.max_tokens = r.value("max_tokens", req.max_tokens);
        if (r.contains("sampling")) {
            const json & s = r.at("sampling");
            req.sampling.temperature = s.value("temperature", req.sampling.temperature);
            req.sampling.top_k = s.value("top_k", req.sampling.top_k);
            req.sampling.top_p = s.value("top_p", req.sampling.top_p);
            req.sampling.min_p = s.value("min_p", req.sampling.min_p);
            req.sampling.repeat_penalty = s.value("repeat_penalty", req.sampling.repeat_penalty);
            req.sampling.repeat_last_n = s.value("repeat_last_n", req.sampling.repeat_last_n);
            req.sampling.presence_penalty = s.value("presence_penalty", req.sampling.presence_penalty);
            req.sampling.seed = s.value("seed", req.sampling.seed);
        }

        jmethodID on_piece = nullptr;
        if (listener != nullptr) {
            jclass cls = env->GetObjectClass(listener);
            on_piece = env->GetMethodID(cls, "onPiece", "([BZ)Z");
            env->DeleteLocalRef(cls);
            if (on_piece == nullptr) {
                env->ExceptionClear();
                return to_bytes(env, error_json("listener has no onPiece([BZ)Z method").dump());
            }
        }

        const khn::GenerateResult res = engine->generate(req, [&](const std::string & piece, khn::Channel ch) -> bool {
            if (on_piece == nullptr) {
                return true;
            }
            jbyteArray arr = to_bytes(env, piece);
            const jboolean keep_going =
                env->CallBooleanMethod(listener, on_piece, arr, ch == khn::Channel::Reasoning ? JNI_TRUE : JNI_FALSE);
            env->DeleteLocalRef(arr);
            if (env->ExceptionCheck()) {
                env->ExceptionDescribe();
                env->ExceptionClear();
                return false;
            }
            return keep_going == JNI_TRUE;
        });

        json out;
        out["ok"] = res.ok;
        out["error"] = res.error;
        out["stop_reason"] = res.stop_reason;
        out["content"] = res.content;
        out["reasoning"] = res.reasoning;
        out["prompt_tokens"] = res.prompt_tokens;
        out["reused_tokens"] = res.reused_tokens;
        out["generated_tokens"] = res.generated_tokens;
        out["dropped_messages"] = res.dropped_messages;
        out["prompt_ms"] = res.prompt_ms;
        out["generation_ms"] = res.generation_ms;
        out["template_fallback"] = res.template_fallback;
        // Invalid UTF-8 in the model output must not make serialization throw.
        return to_bytes(env, out.dump(-1, ' ', false, json::error_handler_t::replace));
    } catch (const std::exception & e) {
        return to_bytes(env, error_json(std::string("generation failed: ") + e.what()).dump());
    } catch (...) {
        return to_bytes(env, error_json("generation failed").dump());
    }
}

} // extern "C"
