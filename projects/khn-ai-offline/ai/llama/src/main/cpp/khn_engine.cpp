// KHN AI OFFLINE - local inference engine (portable C++ core).
#include "khn_engine.h"

#include "chat.h"
#include "common.h"
#include "ggml-backend.h"
#include "llama.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <stdexcept>

namespace khn {

namespace {

using ordered_json = nlohmann::ordered_json;

double now_ms() {
    using namespace std::chrono;
    return duration<double, std::milli>(steady_clock::now().time_since_epoch()).count();
}

bool ends_with(const std::string & s, const std::string & suffix) {
    return s.size() >= suffix.size() && s.compare(s.size() - suffix.size(), suffix.size(), suffix) == 0;
}

std::string rtrim_copy(const std::string & s) {
    size_t end = s.find_last_not_of(" \t\r\n");
    return end == std::string::npos ? std::string() : s.substr(0, end + 1);
}

std::string trim_copy(const std::string & s) {
    size_t begin = s.find_first_not_of(" \t\r\n");
    if (begin == std::string::npos) {
        return std::string();
    }
    size_t end = s.find_last_not_of(" \t\r\n");
    return s.substr(begin, end - begin + 1);
}

bool abort_requested(void * data) {
    auto * flag = static_cast<std::atomic<bool> *>(data);
    return flag != nullptr && flag->load();
}

std::string meta_string(const llama_model * model, const char * key) {
    char buf[512];
    int32_t n = llama_model_meta_val_str(model, key, buf, sizeof(buf));
    if (n < 0) {
        return std::string();
    }
    return std::string(buf, std::min<size_t>(static_cast<size_t>(n), sizeof(buf) - 1));
}

// Tokenizes the rendered prompt part by part: template text may contain special tokens
// (<|im_start|> ...) while user-provided text is tokenized without parsing special tokens,
// so pasted text or imported documents cannot inject control tokens.
std::vector<llama_token> tokenize_prompt(const llama_vocab * vocab, const common_chat_prompt & prompt) {
    std::vector<llama_token> tokens;
    bool first = true;
    for (const auto & part : prompt.parts) {
        if (part.text.empty()) {
            continue;
        }
        auto piece = common_tokenize(vocab, part.text, /* add_special */ first, /* parse_special */ !part.is_input());
        tokens.insert(tokens.end(), piece.begin(), piece.end());
        first = false;
    }
    return tokens;
}

} // namespace

// ---------------------------------------------------------------------------------------------
// UTF-8 helpers
// ---------------------------------------------------------------------------------------------

size_t utf8_complete_prefix_len(const std::string & s) {
    const size_t n = s.size();
    if (n == 0) {
        return 0;
    }
    // Walk back over at most 3 continuation bytes to find the start of the last sequence.
    size_t i = n;
    size_t cont = 0;
    while (i > 0 && cont < 4) {
        const unsigned char c = static_cast<unsigned char>(s[i - 1]);
        if ((c & 0xC0) == 0x80) {
            ++cont;
            --i;
            continue;
        }
        size_t expected;
        if ((c & 0x80) == 0x00) {
            expected = 1;
        } else if ((c & 0xE0) == 0xC0) {
            expected = 2;
        } else if ((c & 0xF0) == 0xE0) {
            expected = 3;
        } else if ((c & 0xF8) == 0xF0) {
            expected = 4;
        } else {
            return n; // invalid lead byte: do not hold anything back
        }
        const size_t have = cont + 1;
        return have >= expected ? n : i - 1;
    }
    return n;
}

// ---------------------------------------------------------------------------------------------
// ThinkSplitter
// ---------------------------------------------------------------------------------------------

ThinkSplitter::ThinkSplitter(std::string start_tag, std::vector<std::string> end_tags, bool starts_in_reasoning)
    : start_tag_(std::move(start_tag)), end_tags_(std::move(end_tags)), in_reasoning_(starts_in_reasoning) {
    end_tags_.erase(std::remove(end_tags_.begin(), end_tags_.end(), std::string()), end_tags_.end());
}

void ThinkSplitter::emit(const std::string & text, std::vector<std::pair<std::string, Channel>> & out) {
    if (text.empty()) {
        return;
    }
    const Channel ch = channel();
    if (!out.empty() && out.back().second == ch) {
        out.back().first += text;
    } else {
        out.emplace_back(text, ch);
    }
}

void ThinkSplitter::feed(const std::string & piece, std::vector<std::pair<std::string, Channel>> & out) {
    pending_ += piece;
    while (!pending_.empty()) {
        // Tags that can switch the current channel.
        std::vector<const std::string *> tags;
        if (in_reasoning_) {
            for (const auto & t : end_tags_) {
                tags.push_back(&t);
            }
        } else if (!start_tag_.empty()) {
            tags.push_back(&start_tag_);
        }
        if (tags.empty()) {
            emit(pending_, out);
            pending_.clear();
            return;
        }
        // Earliest complete tag occurrence.
        size_t best_pos = std::string::npos;
        const std::string * best_tag = nullptr;
        for (const auto * t : tags) {
            size_t p = pending_.find(*t);
            if (p != std::string::npos && p < best_pos) {
                best_pos = p;
                best_tag = t;
            }
        }
        if (best_tag != nullptr) {
            emit(pending_.substr(0, best_pos), out);
            pending_.erase(0, best_pos + best_tag->size());
            in_reasoning_ = !in_reasoning_;
            continue;
        }
        // No complete tag: hold back a suffix that could be the beginning of a tag.
        size_t hold = 0;
        for (const auto * t : tags) {
            const size_t max_len = std::min(t->size() - 1, pending_.size());
            for (size_t len = max_len; len > hold; --len) {
                if (pending_.compare(pending_.size() - len, len, *t, 0, len) == 0) {
                    hold = len;
                    break;
                }
            }
        }
        emit(pending_.substr(0, pending_.size() - hold), out);
        pending_.erase(0, pending_.size() - hold);
        return;
    }
}

void ThinkSplitter::flush(std::vector<std::pair<std::string, Channel>> & out) {
    emit(pending_, out);
    pending_.clear();
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

Engine::Engine() = default;

Engine::~Engine() {
    std::lock_guard<std::mutex> lock(mutex_);
    free_all();
}

void Engine::backend_init(const std::string & backend_dir) {
    static std::once_flag once;
    std::call_once(once, [&]() {
        if (!backend_dir.empty()) {
            ggml_backend_load_all_from_path(backend_dir.c_str());
        } else {
            ggml_backend_load_all();
        }
        llama_backend_init();
    });
}

std::string Engine::system_info() {
    const char * info = llama_print_system_info();
    return info != nullptr ? std::string(info) : std::string();
}

void Engine::free_all() {
    if (tmpls_ != nullptr) {
        common_chat_templates_free(tmpls_);
        tmpls_ = nullptr;
    }
    if (ctx_ != nullptr) {
        llama_free(ctx_);
        ctx_ = nullptr;
    }
    if (model_ != nullptr) {
        llama_model_free(model_);
        model_ = nullptr;
    }
    cached_tokens_.clear();
}

std::string Engine::load(const LoadParams & params) {
    std::lock_guard<std::mutex> lock(mutex_);
    free_all();
    cancel_requested_.store(false);

    if (params.model_path.empty()) {
        return "model path is empty";
    }
    if (params.n_ctx < 256) {
        return "context size must be at least 256 tokens";
    }

    llama_model_params mparams = llama_model_default_params();
    mparams.n_gpu_layers = 0; // CPU only: predictable memory use on phones
    mparams.load_mode = params.use_mmap ? LLAMA_LOAD_MODE_MMAP : LLAMA_LOAD_MODE_NONE;

    model_ = llama_model_load_from_file(params.model_path.c_str(), mparams);
    if (model_ == nullptr) {
        return "the model file could not be loaded (unsupported architecture, corrupted file or not enough memory)";
    }
    if (!llama_model_has_decoder(model_)) {
        free_all();
        return "this model cannot generate text (encoder-only / embedding model)";
    }

    int32_t n_ctx = params.n_ctx;
    const int32_t n_ctx_train = llama_model_n_ctx_train(model_);
    if (n_ctx_train > 0 && n_ctx > n_ctx_train) {
        n_ctx = n_ctx_train;
    }
    const int32_t n_batch = std::max(32, std::min(params.n_batch, n_ctx));

    llama_context_params cparams = llama_context_default_params();
    cparams.n_ctx = static_cast<uint32_t>(n_ctx);
    cparams.n_batch = static_cast<uint32_t>(n_batch);
    cparams.n_ubatch = static_cast<uint32_t>(n_batch);
    cparams.n_seq_max = 1;
    cparams.n_threads = std::max(1, params.n_threads);
    cparams.n_threads_batch = std::max(1, params.n_threads_batch);
    cparams.abort_callback = abort_requested;
    cparams.abort_callback_data = &cancel_requested_;
    cparams.no_perf = true;

    ctx_ = llama_init_from_model(model_, cparams);
    if (ctx_ == nullptr) {
        free_all();
        return "could not create the inference context (not enough memory for this context size?)";
    }

    try {
        tmpls_ = common_chat_templates_init(model_, "").release();
    } catch (const std::exception & e) {
        free_all();
        return std::string("invalid chat template: ") + e.what();
    }

    load_params_ = params;
    load_params_.n_ctx = n_ctx;
    load_params_.n_batch = n_batch;
    cached_tokens_.clear();
    return std::string();
}

void Engine::unload() {
    cancel();
    std::lock_guard<std::mutex> lock(mutex_);
    free_all();
}

bool Engine::is_loaded() const {
    std::lock_guard<std::mutex> lock(mutex_);
    return model_ != nullptr && ctx_ != nullptr;
}

void Engine::cancel() {
    cancel_requested_.store(true);
}

void Engine::reset_cache() {
    std::lock_guard<std::mutex> lock(mutex_);
    if (ctx_ != nullptr) {
        llama_memory_clear(llama_get_memory(ctx_), true);
    }
    cached_tokens_.clear();
}

std::string Engine::model_info_json() const {
    std::lock_guard<std::mutex> lock(mutex_);
    if (model_ == nullptr) {
        return "{}";
    }
    char desc[256];
    llama_model_desc(model_, desc, sizeof(desc));
    ordered_json j;
    j["description"] = std::string(desc);
    j["name"] = meta_string(model_, "general.name");
    j["architecture"] = meta_string(model_, "general.architecture");
    j["size_bytes"] = llama_model_size(model_);
    j["n_params"] = llama_model_n_params(model_);
    j["n_ctx_train"] = llama_model_n_ctx_train(model_);
    j["n_ctx"] = ctx_ != nullptr ? llama_n_ctx(ctx_) : 0;
    j["is_recurrent"] = llama_model_is_recurrent(model_);
    j["is_hybrid"] = llama_model_is_hybrid(model_);
    j["has_chat_template"] = tmpls_ != nullptr && common_chat_templates_was_explicit(tmpls_);
    j["supports_thinking"] = tmpls_ != nullptr && common_chat_templates_support_enable_thinking(tmpls_);
    j["n_threads"] = load_params_.n_threads;
    j["n_threads_batch"] = load_params_.n_threads_batch;
    return j.dump();
}

bool Engine::render(const GenerateRequest & req, RenderedPrompt & out, std::string & error) const {
    if (model_ == nullptr || tmpls_ == nullptr) {
        error = "no model loaded";
        return false;
    }
    common_chat_templates_inputs inputs;
    for (const auto & m : req.messages) {
        common_chat_msg msg;
        msg.role = m.role;
        msg.content = m.content;
        inputs.messages.push_back(std::move(msg));
    }
    inputs.add_generation_prompt = true;
    inputs.enable_thinking = req.enable_thinking;
    inputs.reasoning_format = COMMON_REASONING_FORMAT_DEEPSEEK;

    common_chat_params params;
    bool fallback = false;
    try {
        inputs.use_jinja = true;
        params = common_chat_templates_apply(tmpls_, inputs);
    } catch (const std::exception & jinja_error) {
        // Some Jinja templates reject unusual message sequences: fall back to the built-in
        // (non-Jinja) formatter, which supports the common template families.
        try {
            inputs.use_jinja = false;
            params = common_chat_templates_apply(tmpls_, inputs);
            fallback = true;
        } catch (const std::exception & legacy_error) {
            error = std::string("chat template error: ") + jinja_error.what() + " / " + legacy_error.what();
            return false;
        }
    }

    const llama_vocab * vocab = llama_model_get_vocab(model_);
    out.tokens = tokenize_prompt(vocab, params.prompt);
    out.text = params.prompt.str();
    out.template_fallback = fallback;
    out.additional_stops = params.additional_stops;
    out.thinking_start_tag = params.thinking_start_tag;
    out.thinking_end_tags = params.thinking_end_tags;
    if (out.thinking_start_tag.empty()) {
        out.thinking_start_tag = "<think>";
    }
    if (out.thinking_end_tags.empty()) {
        out.thinking_end_tags = {"</think>"};
    }
    // When thinking is enabled, templates usually open the reasoning block in the generation
    // prompt itself (e.g. "<|im_start|>assistant\n<think>\n"): the output then starts inside it.
    out.starts_in_reasoning = req.enable_thinking && ends_with(rtrim_copy(out.text), out.thinking_start_tag);
    return true;
}

llama_sampler * Engine::build_sampler(const SamplingParams & sp) const {
    llama_sampler_chain_params cparams = llama_sampler_chain_default_params();
    cparams.no_perf = true;
    llama_sampler * chain = llama_sampler_chain_init(cparams);
    const llama_vocab * vocab = llama_model_get_vocab(model_);

    if (sp.repeat_last_n != 0 && (sp.repeat_penalty != 1.0f || sp.presence_penalty != 0.0f)) {
        llama_sampler_chain_add(chain, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), sp.repeat_last_n,
                                                                    std::max(0.01f, sp.repeat_penalty), 0.0f,
                                                                    sp.presence_penalty));
    }
    if (sp.temperature <= 0.0f) {
        llama_sampler_chain_add(chain, llama_sampler_init_greedy());
        return chain;
    }
    if (sp.top_k > 0) {
        llama_sampler_chain_add(chain, llama_sampler_init_top_k(sp.top_k));
    }
    if (sp.top_p > 0.0f && sp.top_p < 1.0f) {
        llama_sampler_chain_add(chain, llama_sampler_init_top_p(sp.top_p, 1));
    }
    if (sp.min_p > 0.0f) {
        llama_sampler_chain_add(chain, llama_sampler_init_min_p(sp.min_p, 1));
    }
    llama_sampler_chain_add(chain, llama_sampler_init_temp(sp.temperature));
    llama_sampler_chain_add(chain, llama_sampler_init_dist(sp.seed));
    return chain;
}

GenerateResult Engine::generate(const GenerateRequest & req_in, const PieceCallback & on_piece) {
    std::lock_guard<std::mutex> lock(mutex_);
    GenerateResult result;
    cancel_requested_.store(false);

    if (model_ == nullptr || ctx_ == nullptr) {
        result.error = "no model loaded";
        result.stop_reason = "error";
        return result;
    }
    if (req_in.messages.empty()) {
        result.error = "no messages";
        result.stop_reason = "error";
        return result;
    }

    const int32_t n_ctx = static_cast<int32_t>(llama_n_ctx(ctx_));
    const int32_t max_tokens = std::max(1, std::min(req_in.max_tokens, n_ctx - 16));
    // Room kept free for the answer: the prompt may use the rest of the window.
    const int32_t reserve = std::max(64, std::min(max_tokens, n_ctx / 2));
    const int32_t max_prompt = n_ctx - reserve;

    // 1. Render the conversation, dropping the oldest turns until it fits the context window.
    GenerateRequest req = req_in;
    RenderedPrompt rendered;
    std::string error;
    while (true) {
        if (!render(req, rendered, error)) {
            result.error = error;
            result.stop_reason = "error";
            return result;
        }
        if (static_cast<int32_t>(rendered.tokens.size()) <= max_prompt) {
            break;
        }
        // Find the oldest message that is neither a system message nor the last message.
        auto it = std::find_if(req.messages.begin(), req.messages.end() - 1,
                               [](const ChatMessage & m) { return m.role != "system"; });
        if (it == req.messages.end() - 1) {
            result.error = "the message is too long for the context window (" +
                           std::to_string(rendered.tokens.size()) + " tokens, maximum " + std::to_string(max_prompt) +
                           ")";
            result.stop_reason = "error";
            return result;
        }
        req.messages.erase(it);
        result.dropped_messages++;
    }
    result.template_fallback = rendered.template_fallback;
    const std::vector<llama_token> & tokens = rendered.tokens;
    result.prompt_tokens = static_cast<int32_t>(tokens.size());
    if (tokens.empty()) {
        result.error = "empty prompt after tokenization";
        result.stop_reason = "error";
        return result;
    }

    // 2. Reuse the KV cache for the common prefix with the previous request.
    llama_memory_t mem = llama_get_memory(ctx_);
    size_t n_keep = 0;
    while (n_keep < cached_tokens_.size() && n_keep < tokens.size() && cached_tokens_[n_keep] == tokens[n_keep]) {
        n_keep++;
    }
    if (n_keep >= tokens.size()) {
        n_keep = tokens.size() - 1; // at least one token must be evaluated to get fresh logits
    }
    if (n_keep < cached_tokens_.size()) {
        // Recurrent / hybrid models cannot always drop a partial sequence: start from scratch then.
        if (!llama_memory_seq_rm(mem, 0, static_cast<llama_pos>(n_keep), -1)) {
            llama_memory_clear(mem, true);
            n_keep = 0;
        }
    }
    cached_tokens_.resize(n_keep);
    result.reused_tokens = static_cast<int32_t>(n_keep);

    llama_batch_ext * batch = llama_batch_ext_init(ctx_);
    if (batch == nullptr) {
        result.error = "could not allocate the batch";
        result.stop_reason = "error";
        return result;
    }
    llama_sampler * sampler = nullptr;

    auto fail = [&](const std::string & message, const char * reason) {
        // The cache content is unknown after a failed or aborted evaluation: reset it.
        llama_memory_clear(mem, true);
        cached_tokens_.clear();
        result.ok = false;
        result.error = message;
        result.stop_reason = reason;
    };

    // 3. Evaluate the new part of the prompt in chunks.
    const double t_prompt = now_ms();
    const int32_t n_batch = load_params_.n_batch;
    bool failed = false;
    for (size_t i = n_keep; i < tokens.size(); i += static_cast<size_t>(n_batch)) {
        if (cancel_requested_.load()) {
            fail("cancelled", "cancelled");
            failed = true;
            break;
        }
        const size_t end = std::min(tokens.size(), i + static_cast<size_t>(n_batch));
        llama_batch_ext_clear(batch);
        for (size_t j = i; j < end; ++j) {
            const int32_t idx = llama_batch_ext_add_token(batch, 0, tokens[j]);
            if (idx < 0) {
                fail("batch overflow", "error");
                failed = true;
                break;
            }
            const llama_pos pos = static_cast<llama_pos>(j);
            llama_batch_ext_set_pos(batch, idx, &pos);
            if (j + 1 == tokens.size()) {
                llama_batch_ext_set_output_logits(batch, idx, true);
            }
        }
        if (failed) {
            break;
        }
        const int32_t rc = llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch);
        if (rc != 0) {
            if (cancel_requested_.load()) {
                fail("cancelled", "cancelled");
            } else {
                fail("prompt evaluation failed (code " + std::to_string(rc) + ")", "error");
            }
            failed = true;
            break;
        }
        cached_tokens_.insert(cached_tokens_.end(), tokens.begin() + static_cast<std::ptrdiff_t>(i),
                              tokens.begin() + static_cast<std::ptrdiff_t>(end));
    }
    result.prompt_ms = now_ms() - t_prompt;

    // 4. Sample and stream the answer.
    std::string content;
    std::string reasoning;
    if (!failed) {
        sampler = build_sampler(req.sampling);
        const llama_vocab * vocab = llama_model_get_vocab(model_);
        ThinkSplitter splitter(rendered.thinking_start_tag, rendered.thinking_end_tags, rendered.starts_in_reasoning);
        std::vector<std::pair<std::string, Channel>> out;
        std::string utf8_pending;
        std::string raw_output;
        size_t stop_scan_from = 0;
        bool callback_stopped = false;

        auto deliver = [&](bool final_flush) -> bool {
            if (final_flush) {
                splitter.flush(out);
            }
            for (auto & item : out) {
                if (item.second == Channel::Reasoning) {
                    reasoning += item.first;
                } else {
                    content += item.first;
                }
                if (on_piece && !on_piece(item.first, item.second)) {
                    callback_stopped = true;
                }
            }
            out.clear();
            return !callback_stopped;
        };

        const double t_gen = now_ms();
        llama_pos pos = static_cast<llama_pos>(tokens.size());
        result.stop_reason = "length";
        while (result.generated_tokens < max_tokens) {
            if (cancel_requested_.load() || callback_stopped) {
                result.stop_reason = "cancelled";
                break;
            }
            if (pos >= n_ctx) {
                result.stop_reason = "context_full";
                break;
            }
            const llama_token id = llama_sampler_sample(sampler, ctx_, -1);
            if (llama_vocab_is_eog(vocab, id)) {
                result.stop_reason = "eos";
                break;
            }
            const std::string piece = common_token_to_piece(vocab, id, true);
            raw_output += piece;
            utf8_pending += piece;
            result.generated_tokens++;

            // Stop strings requested by the chat template (checked on the raw text).
            bool hit_stop = false;
            for (const auto & stop : rendered.additional_stops) {
                if (stop.empty()) {
                    continue;
                }
                const size_t from = stop_scan_from > stop.size() ? stop_scan_from - stop.size() : 0;
                const size_t found = raw_output.find(stop, from);
                if (found != std::string::npos) {
                    // Remove the stop string (and what follows) from the pending text.
                    const size_t cut = raw_output.size() - found;
                    utf8_pending.resize(utf8_pending.size() > cut ? utf8_pending.size() - cut : 0);
                    hit_stop = true;
                    break;
                }
            }
            stop_scan_from = raw_output.size();

            const size_t complete = utf8_complete_prefix_len(utf8_pending);
            if (complete > 0) {
                splitter.feed(utf8_pending.substr(0, complete), out);
                utf8_pending.erase(0, complete);
                deliver(false);
            }
            if (hit_stop) {
                result.stop_reason = "stop_string";
                break;
            }

            llama_batch_ext_clear(batch);
            const int32_t idx = llama_batch_ext_add_token(batch, 0, id);
            llama_batch_ext_set_pos(batch, idx, &pos);
            llama_batch_ext_set_output_logits(batch, idx, true);
            const int32_t rc = llama_process(ctx_, LLAMA_PROCESS_TYPE_DECODE, batch);
            if (rc != 0) {
                if (cancel_requested_.load()) {
                    result.stop_reason = "cancelled";
                    // The aborted token is not in the cache: keep what was evaluated before it.
                } else {
                    fail("token evaluation failed (code " + std::to_string(rc) + ")", "error");
                    failed = true;
                }
                break;
            }
            cached_tokens_.push_back(id);
            pos++;
        }
        if (!utf8_pending.empty() && !failed) {
            splitter.feed(utf8_pending, out); // incomplete trailing bytes: deliver as-is
        }
        deliver(true);
        result.generation_ms = now_ms() - t_gen;
        if (result.stop_reason == "cancelled" && !failed) {
            // A cancelled step may have left an aborted evaluation behind: keep the cache only
            // if its size still matches what we recorded.
            const llama_pos max_pos = llama_memory_seq_pos_max(mem, 0);
            if (max_pos + 1 != static_cast<llama_pos>(cached_tokens_.size())) {
                llama_memory_clear(mem, true);
                cached_tokens_.clear();
            }
        }
    }

    if (sampler != nullptr) {
        llama_sampler_free(sampler);
    }
    llama_batch_ext_free(batch);

    // A cancellation requested by the user is a normal outcome, not an error.
    if (!failed || result.stop_reason == "cancelled") {
        result.ok = true;
        result.error.clear();
    }
    result.content = trim_copy(content);
    result.reasoning = trim_copy(reasoning);
    cancel_requested_.store(false);
    return result;
}

} // namespace khn
