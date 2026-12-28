// C++ micro/CLI benchmark entry point: reporting helpers and benchmark dispatch.
#include "bench.h"

#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>

static std::chrono::steady_clock::time_point gStart;
static bool gWantAll = true;
static std::string gOnly;

static bool want(const char* name)
{
    if (gWantAll) return true;
    size_t pos = 0;
    std::string key(name);
    while (pos <= gOnly.size()) {
        size_t end = gOnly.find(',', pos);
        if (end == std::string::npos) end = gOnly.size();
        if (gOnly.compare(pos, end - pos, key) == 0) return true;
        pos = end + 1;
    }
    return false;
}

double elapsedMs()
{
    auto now = std::chrono::steady_clock::now();
    return std::chrono::duration<double, std::milli>(now - gStart).count();
}

void report(const char* name, double ms, const std::string& checksum)
{
    std::printf("{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":\"%s\"}\n",
                name, ms, checksum.c_str());
}

void reportSize(const char* name, double ms, const std::string& checksum, size_t size)
{
    std::printf("{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":\"%s\",\"size\":%zu}\n",
                name, ms, checksum.c_str(), size);
}

void begin() { gStart = std::chrono::steady_clock::now(); }

std::string hexStr(const unsigned char* p, size_t n)
{
    static const char* h = "0123456789abcdef";
    std::string out;
    out.resize(n * 2);
    for (size_t i = 0; i < n; ++i) {
        out[2 * i] = h[p[i] >> 4];
        out[2 * i + 1] = h[p[i] & 15];
    }
    return out;
}

uint32_t fnv1a(const unsigned char* data, size_t len, int passes)
{
    uint32_t h = 2166136261u;
    for (int p = 0; p < passes; ++p) {
        for (size_t i = 0; i < len; ++i) {
            h ^= data[i];
            h *= 16777619u;
        }
    }
    return h;
}

int main(int argc, char** argv)
{
    const char* env = std::getenv("MICRO_ONLY");
    if (env && *env) {
        gWantAll = false;
        gOnly = env;
    }
    std::string ndjsonPath = "data/events.ndjson";
    if (argc > 1) ndjsonPath = argv[1];

    if (want("fib")) {
        begin();
        int64_t r = fib(38);
        report("fib", elapsedMs(), std::to_string(r));
    }
    if (want("sieve")) {
        begin();
        int r = sieve(50000000);
        report("sieve", elapsedMs(), std::to_string(r));
    }
    if (want("hash")) hashFnv();
    if (want("sha256")) hashSha256();
    if (want("gzip")) gzipBench();
    if (want("brotli")) brotliBench();
    if (want("regex")) regexBench();
    if (want("sort")) sortBench();
    if (want("alloc")) allocBench();
    if (want("json")) jsonBench();
    if (want("msgpack")) msgpackBench();
    if (want("spawn")) spawnBench();
    if (want("dot")) dotBench();
    if (want("lru")) lruBench();
    if (want("ed25519")) ed25519Bench();
    if (want("base64")) base64Bench();
    if (want("html")) htmlBench();
    if (want("hmac")) hmacBench();
    if (want("matmul")) matmulBench();
    if (want("aesgcm")) aesBench();
    if (want("url")) urlBench();
    if (want("datetime")) datetimeBench();
    if (want("bigint")) bigintBench();
    if (want("jsonschema")) jsonschemaBench();
    if (want("ndjson")) ndjsonBench(ndjsonPath);
    return 0;
}
