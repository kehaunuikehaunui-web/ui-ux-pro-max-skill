// Host-side verification of the KHN native engine against a real GGUF model.
// Not part of the Android build. Usage: khn_engine_host_test <model.gguf>
#include "../khn_engine.h"

#include <cstdio>
#include <cstdlib>
#include <string>
#include <thread>
#include <vector>

using namespace khn;

static int g_failures = 0;
static int g_checks = 0;

#define CHECK(cond, msg)                                                         \
    do {                                                                         \
        g_checks++;                                                              \
        if (!(cond)) {                                                           \
            g_failures++;                                                        \
            std::fprintf(stderr, "  [FAIL] %s (%s:%d)\n", msg, __FILE__, __LINE__); \
        } else {                                                                 \
            std::fprintf(stderr, "  [ OK ] %s\n", msg);                          \
        }                                                                        \
    } while (0)

static bool valid_utf8(const std::string & s) {
    size_t i = 0;
    while (i < s.size()) {
        const unsigned char c = static_cast<unsigned char>(s[i]);
        size_t n = (c & 0x80) == 0 ? 1 : (c & 0xE0) == 0xC0 ? 2 : (c & 0xF0) == 0xE0 ? 3 : (c & 0xF8) == 0xF0 ? 4 : 0;
        if (n == 0 || i + n > s.size()) {
            return false;
        }
        for (size_t k = 1; k < n; ++k) {
            if ((static_cast<unsigned char>(s[i + k]) & 0xC0) != 0x80) {
                return false;
            }
        }
        i += n;
    }
    return true;
}

static void test_utf8_prefix() {
    std::fprintf(stderr, "== utf8_complete_prefix_len\n");
    CHECK(utf8_complete_prefix_len("abc") == 3, "ascii complete");
    const std::string e_acute = "\xC3\xA9";        // é
    const std::string emoji = "\xF0\x9F\x98\x80";  // 😀
    CHECK(utf8_complete_prefix_len("a" + e_acute) == 3, "2-byte complete");
    CHECK(utf8_complete_prefix_len("a" + e_acute.substr(0, 1)) == 1, "2-byte truncated");
    CHECK(utf8_complete_prefix_len(emoji) == 4, "4-byte complete");
    CHECK(utf8_complete_prefix_len("x" + emoji.substr(0, 3)) == 1, "4-byte truncated after 3");
    CHECK(utf8_complete_prefix_len(emoji.substr(0, 1)) == 0, "lone lead byte");
}

static std::string join(const std::vector<std::pair<std::string, Channel>> & v, Channel ch) {
    std::string s;
    for (const auto & p : v) {
        if (p.second == ch) {
            s += p.first;
        }
    }
    return s;
}

static void test_think_splitter() {
    std::fprintf(stderr, "== ThinkSplitter\n");
    {
        ThinkSplitter sp("<think>", {"</think>"}, false);
        std::vector<std::pair<std::string, Channel>> out;
        for (const char * piece : {"Hel", "lo <th", "ink>rea", "son</th", "ink> answer"}) {
            sp.feed(piece, out);
        }
        sp.flush(out);
        CHECK(join(out, Channel::Reasoning) == "reason", "reasoning extracted across split tags");
        CHECK(join(out, Channel::Content) == "Hello  answer", "content keeps text around tags");
    }
    {
        ThinkSplitter sp("<think>", {"</think>"}, true);
        std::vector<std::pair<std::string, Channel>> out;
        sp.feed("step 1\n</think>\n\nDone.", out);
        sp.flush(out);
        CHECK(join(out, Channel::Reasoning) == "step 1\n", "starts in reasoning");
        CHECK(join(out, Channel::Content) == "\n\nDone.", "switches to content");
    }
    {
        ThinkSplitter sp("<think>", {"</think>"}, false);
        std::vector<std::pair<std::string, Channel>> out;
        sp.feed("a < b and <thx", out);
        sp.flush(out);
        CHECK(join(out, Channel::Content) == "a < b and <thx", "non-tag '<' text is preserved");
    }
}

struct Collected {
    std::string content;
    std::string reasoning;
    int pieces = 0;
};

static GenerateResult run(Engine & engine, const GenerateRequest & req, Collected & c, int stop_after = -1) {
    return engine.generate(req, [&](const std::string & piece, Channel ch) {
        (ch == Channel::Reasoning ? c.reasoning : c.content) += piece;
        c.pieces++;
        std::fputs(piece.c_str(), stdout);
        std::fflush(stdout);
        return stop_after < 0 || c.pieces < stop_after;
    });
}

static void print_stats(const GenerateResult & r) {
    std::fprintf(stderr,
                 "\n  -> ok=%d stop=%s prompt=%d reused=%d gen=%d dropped=%d fallback=%d pp=%.0fms tg=%.0fms (%.1f tok/s)%s%s\n",
                 r.ok, r.stop_reason.c_str(), r.prompt_tokens, r.reused_tokens, r.generated_tokens, r.dropped_messages,
                 r.template_fallback, r.prompt_ms, r.generation_ms,
                 r.generation_ms > 0 ? 1000.0 * r.generated_tokens / r.generation_ms : 0.0, r.error.empty() ? "" : " error=",
                 r.error.c_str());
}

int main(int argc, char ** argv) {
    test_utf8_prefix();
    test_think_splitter();

    if (argc < 2) {
        std::fprintf(stderr, "usage: %s model.gguf\n", argv[0]);
        return 2;
    }

    Engine::backend_init("");
    std::fprintf(stderr, "system: %s\n", Engine::system_info().c_str());

    Engine engine;
    LoadParams lp;
    lp.model_path = argv[1];
    lp.n_ctx = 2048;
    lp.n_threads = 4;
    lp.n_threads_batch = 4;
    std::fprintf(stderr, "== load\n");
    const std::string err = engine.load(lp);
    CHECK(err.empty(), "model loads");
    if (!err.empty()) {
        std::fprintf(stderr, "load error: %s\n", err.c_str());
        return 1;
    }
    std::fprintf(stderr, "info: %s\n", engine.model_info_json().c_str());

    const std::string system =
        "Tu es KHN AI, un assistant personnel qui fonctionne hors ligne sur un telephone Android. "
        "Reponds dans la langue de l'utilisateur, de facon concise et exacte.";

    // 1. French single turn
    std::fprintf(stderr, "== single turn (fr)\n");
    GenerateRequest req;
    req.messages = {{"system", system}, {"user", "Explique en deux phrases ce qu'est la photosynthese."}};
    req.max_tokens = 160;
    Collected c1;
    GenerateResult r1 = run(engine, req, c1);
    print_stats(r1);
    CHECK(r1.ok, "generation succeeds");
    CHECK(!r1.content.empty(), "non-empty answer");
    CHECK(r1.reasoning.empty(), "no reasoning when thinking is disabled");
    CHECK(valid_utf8(c1.content), "streamed text is valid UTF-8");
    CHECK(r1.stop_reason == "eos" || r1.stop_reason == "length", "stops on EOS or length");

    // 2. Multi-turn follow-up (KV cache reuse when possible)
    std::fprintf(stderr, "== follow-up turn\n");
    req.messages.push_back({"assistant", r1.content});
    req.messages.push_back({"user", "Donne un exemple de plante."});
    Collected c2;
    GenerateResult r2 = run(engine, req, c2);
    print_stats(r2);
    CHECK(r2.ok && !r2.content.empty(), "follow-up answer");

    // 3. Spanish + emoji (4-byte UTF-8)
    std::fprintf(stderr, "== spanish + emoji\n");
    GenerateRequest req3;
    req3.messages = {{"system", system},
                     {"user", "Responde en espanol con una frase corta y termina con el emoji \xF0\x9F\x98\x80"}};
    req3.max_tokens = 60;
    Collected c3;
    GenerateResult r3 = run(engine, req3, c3);
    print_stats(r3);
    CHECK(r3.ok && valid_utf8(c3.content), "spanish answer valid UTF-8");

    // 4. Cancellation from the callback, then a normal generation must still work.
    std::fprintf(stderr, "== cancellation\n");
    GenerateRequest req4;
    req4.messages = {{"system", system}, {"user", "Write a long story about a robot learning to paint."}};
    req4.max_tokens = 400;
    Collected c4;
    GenerateResult r4 = run(engine, req4, c4, 5);
    print_stats(r4);
    CHECK(r4.stop_reason == "cancelled", "stop requested by callback");
    CHECK(r4.generated_tokens < 40, "stops quickly after cancellation");

    // 5. Cancellation from another thread.
    std::fprintf(stderr, "== cancellation from another thread\n");
    Collected c5;
    std::thread canceller([&]() {
        std::this_thread::sleep_for(std::chrono::milliseconds(300));
        engine.cancel();
    });
    GenerateResult r5 = run(engine, req4, c5);
    canceller.join();
    print_stats(r5);
    CHECK(r5.stop_reason == "cancelled", "engine.cancel() stops generation");

    // Greedy decoding must be reproducible after a cancel: proves the KV cache was reset
    // correctly (answer correctness is a model-quality question, not an engine property).
    GenerateRequest req6;
    req6.messages = {{"user", "Name three colors."}};
    req6.max_tokens = 24;
    req6.sampling.temperature = 0.0f;
    std::fprintf(stderr, "== after cancel (greedy, twice)\n");
    Collected c6a;
    GenerateResult r6a = run(engine, req6, c6a);
    print_stats(r6a);
    engine.reset_cache();
    Collected c6b;
    GenerateResult r6b = run(engine, req6, c6b);
    print_stats(r6b);
    CHECK(r6a.ok && r6b.ok && !r6a.content.empty(), "greedy generation after a cancel");
    CHECK(r6a.content == r6b.content, "greedy output is reproducible (cache state is clean)");

    // 6. Thinking mode
    std::fprintf(stderr, "== thinking enabled\n");
    GenerateRequest req7;
    req7.messages = {{"user", "Is 17 a prime number? Answer yes or no."}};
    req7.enable_thinking = true;
    req7.max_tokens = 400;
    Collected c7;
    GenerateResult r7 = run(engine, req7, c7);
    print_stats(r7);
    std::fprintf(stderr, "  reasoning chars=%zu content chars=%zu\n", r7.reasoning.size(), r7.content.size());
    CHECK(r7.ok, "thinking generation succeeds");
    CHECK(!r7.reasoning.empty(), "reasoning separated from content");

    // 7. Context window management with a small context.
    std::fprintf(stderr, "== context overflow handling\n");
    Engine small;
    LoadParams lp2 = lp;
    lp2.n_ctx = 512;
    CHECK(small.load(lp2).empty(), "small context loads");
    GenerateRequest req8;
    req8.messages.push_back({"system", "You are a helpful assistant."});
    std::string filler;
    for (int i = 0; i < 40; ++i) {
        filler += "This is filler sentence number " + std::to_string(i) + ". ";
    }
    for (int i = 0; i < 6; ++i) {
        req8.messages.push_back({"user", filler});
        req8.messages.push_back({"assistant", "Noted."});
    }
    req8.messages.push_back({"user", "Say hello."});
    req8.max_tokens = 32;
    Collected c8;
    GenerateResult r8 = run(small, req8, c8);
    print_stats(r8);
    CHECK(r8.ok, "long history still answers");
    CHECK(r8.dropped_messages > 0, "oldest messages dropped to fit");

    GenerateRequest req9;
    req9.messages = {{"user", filler + filler + filler}};
    Collected c9;
    GenerateResult r9 = run(small, req9, c9);
    print_stats(r9);
    CHECK(!r9.ok && r9.stop_reason == "error", "too long single message reports an error");

    engine.unload();
    CHECK(!engine.is_loaded(), "unload releases the model");

    std::fprintf(stderr, "\n%d/%d checks passed\n", g_checks - g_failures, g_checks);
    return g_failures == 0 ? 0 : 1;
}
