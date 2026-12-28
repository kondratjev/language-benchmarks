#include "bench.h"

#include <brotli/decode.h>
#include <brotli/encode.h>
#include <zlib.h>

#include <cstdint>
#include <cstdlib>
#include <string>
#include <vector>

// Compression workloads: gzip and Brotli.

static const char* GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n";

void gzipBench()
{
    constexpr int ITERS = 200;
    constexpr size_t SIZE = 65536;
    std::string pat = GZIP_PATTERN;
    std::vector<uint8_t> input(SIZE);
    for (size_t i = 0; i < SIZE; ++i) input[i] = uint8_t(pat[i % pat.size()]);
    std::vector<uint8_t> comp(compressBound(SIZE) + 64);
    std::vector<uint8_t> out(SIZE + 16);
    int acc = 0;
    int lastSize = 0;
    begin();
    for (int it = 0; it < ITERS; ++it) {
        z_stream zs{};
        if (deflateInit2(&zs, 6, Z_DEFLATED, 15 + 16, 8, Z_DEFAULT_STRATEGY) != Z_OK) std::exit(1);
        zs.next_in = input.data();
        zs.avail_in = SIZE;
        zs.next_out = comp.data();
        zs.avail_out = static_cast<uInt>(comp.size());
        deflate(&zs, Z_FINISH);
        lastSize = static_cast<int>(zs.total_out);
        deflateEnd(&zs);

        z_stream inf{};
        if (inflateInit2(&inf, 15 + 16) != Z_OK) std::exit(1);
        inf.next_in = comp.data();
        inf.avail_in = lastSize;
        inf.next_out = out.data();
        inf.avail_out = static_cast<uInt>(out.size());
        inflate(&inf, Z_FINISH);
        int outLen = static_cast<int>(inf.total_out);
        inflateEnd(&inf);
        acc += outLen;
        if (it == ITERS - 1) {
            uint32_t cs = fnv1a(out.data(), outLen, 1);
            reportSize("gzip", elapsedMs(),
                       std::to_string(cs) + ":" + std::to_string(acc), lastSize);
        }
    }
}

void brotliBench()
{
    constexpr int ITERS = 200;
    constexpr size_t SIZE = 65536;
    std::string pat = GZIP_PATTERN;
    std::vector<uint8_t> input(SIZE);
    for (size_t i = 0; i < SIZE; ++i) input[i] = uint8_t(pat[i % pat.size()]);
    size_t maxOut = BrotliEncoderMaxCompressedSize(SIZE);
    std::vector<uint8_t> comp(maxOut);
    std::vector<uint8_t> out(SIZE + 16);
    int acc = 0;
    size_t lastSize = 0;
    begin();
    for (int it = 0; it < ITERS; ++it) {
        size_t compSize = maxOut;
        if (!BrotliEncoderCompress(4, 22, BROTLI_MODE_GENERIC, SIZE, input.data(),
                                   &compSize, comp.data())) std::exit(1);
        size_t outSize = out.size();
        if (BrotliDecoderDecompress(compSize, comp.data(), &outSize, out.data()) !=
            BROTLI_DECODER_RESULT_SUCCESS) std::exit(1);
        acc += static_cast<int>(outSize);
        lastSize = compSize;
        if (it == ITERS - 1) {
            uint32_t cs = fnv1a(out.data(), outSize, 1);
            reportSize("brotli", elapsedMs(),
                       std::to_string(cs) + ":" + std::to_string(acc), lastSize);
        }
    }
}
