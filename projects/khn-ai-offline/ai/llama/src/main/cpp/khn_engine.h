// KHN AI OFFLINE - local inference engine (portable C++ core, no JNI here).
// The same code is compiled into the Android library (with khn_jni.cpp) and into
// the host test driver (host/engine_host_test.cpp) so that it can be verified
// against a real GGUF model on a development machine.
#pragma once

#include <atomic>
#include <cstdint>
#include <functional>
#include <mutex>
#include <string>
#include <vector>

struct llama_model;
struct llama_context;
struct llama_sampler;
struct common_chat_templates;

namespace khn {

struct LoadParams {
    std::string model_path;
    int32_t n_ctx = 2048;        // context window (tokens)
    int32_t n_threads = 4;       // threads used for token generation
    int32_t n_threads_batch = 4; // threads used for prompt processing
    int32_t n_batch = 256;       // prompt processing chunk size
    bool use_mmap = true;        // file-backed weights: pages can be reclaimed by the OS
};

struct SamplingParams {
    float temperature = 0.7f; // <= 0 means greedy decoding
    int32_t top_k = 20;
    float top_p = 0.8f;
    float min_p = 0.0f;
    float repeat_penalty = 1.05f;
    int32_t repeat_last_n = 64;
    float presence_penalty = 0.0f;
    uint32_t seed = 0xFFFFFFFF; // LLAMA_DEFAULT_SEED (random)
};

struct ChatMessage {
    std::string role; // "system" | "user" | "assistant"
    std::string content;
};

struct GenerateRequest {
    std::vector<ChatMessage> messages;
    bool enable_thinking = false;
    int32_t max_tokens = 512;
    SamplingParams sampling;
};

enum class Channel { Content = 0, Reasoning = 1 };

// Receives UTF-8-valid text pieces as they are generated. Return false to stop.
using PieceCallback = std::function<bool(const std::string & piece, Channel channel)>;

struct GenerateResult {
    bool ok = false;
    std::string error;       // set when ok == false
    std::string stop_reason; // eos | length | cancelled | context_full | stop_string | error
    std::string content;     // final answer text (reasoning removed)
    std::string reasoning;   // reasoning text, if the model produced any
    int32_t prompt_tokens = 0;
    int32_t reused_tokens = 0;      // prompt tokens served from the KV cache
    int32_t generated_tokens = 0;
    int32_t dropped_messages = 0;   // oldest messages dropped to fit the context window
    double prompt_ms = 0.0;
    double generation_ms = 0.0;
    bool template_fallback = false; // true when the Jinja template failed and the legacy formatter was used
};

struct RenderedPrompt {
    std::vector<int32_t> tokens;
    std::string text;
    std::string thinking_start_tag;
    std::vector<std::string> thinking_end_tags;
    std::vector<std::string> additional_stops;
    bool starts_in_reasoning = false;
    bool template_fallback = false;
};

// Splits a streamed text into reasoning / content channels using the thinking tags of the
// chat template. Handles tags split across several pieces.
class ThinkSplitter {
public:
    ThinkSplitter(std::string start_tag, std::vector<std::string> end_tags, bool starts_in_reasoning);
    // Feeds a piece; emitted (text, channel) pairs are appended to `out`.
    void feed(const std::string & piece, std::vector<std::pair<std::string, Channel>> & out);
    // Flushes held-back text at the end of the stream.
    void flush(std::vector<std::pair<std::string, Channel>> & out);
    Channel channel() const { return in_reasoning_ ? Channel::Reasoning : Channel::Content; }

private:
    void emit(const std::string & text, std::vector<std::pair<std::string, Channel>> & out);
    std::string start_tag_;
    std::vector<std::string> end_tags_;
    bool in_reasoning_;
    std::string pending_;
};

// Returns the length of the longest prefix of `s` that does not end in the middle of a
// UTF-8 multi-byte sequence.
size_t utf8_complete_prefix_len(const std::string & s);

class Engine {
public:
    Engine();
    ~Engine();
    Engine(const Engine &) = delete;
    Engine & operator=(const Engine &) = delete;

    // Must be called once per process before any model is loaded.
    // backend_dir: directory holding the dynamically loadable ggml backends (may be empty).
    static void backend_init(const std::string & backend_dir);
    static std::string system_info();

    // Returns an empty string on success, otherwise a human readable error.
    std::string load(const LoadParams & params);
    void unload();
    bool is_loaded() const;

    // JSON object describing the loaded model (or "{}" when nothing is loaded).
    std::string model_info_json() const;

    // Renders the chat with the model's template and tokenizes it (exposed for tests).
    bool render(const GenerateRequest & req, RenderedPrompt & out, std::string & error) const;

    GenerateResult generate(const GenerateRequest & req, const PieceCallback & on_piece);

    // Thread-safe: asks the running generation to stop as soon as possible.
    void cancel();

    // Drops the cached prompt state (e.g. when switching conversations).
    void reset_cache();

private:
    llama_sampler * build_sampler(const SamplingParams & sp) const;
    void free_all();

    llama_model * model_ = nullptr;
    llama_context * ctx_ = nullptr;
    common_chat_templates * tmpls_ = nullptr;
    LoadParams load_params_;
    std::vector<int32_t> cached_tokens_; // tokens currently held in the KV cache (sequence 0)
    std::atomic<bool> cancel_requested_{false};
    mutable std::mutex mutex_; // serializes load / generate / unload
};

} // namespace khn
