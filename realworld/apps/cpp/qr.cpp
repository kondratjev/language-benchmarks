#include "app.h"

#include <zlib.h>

#include <array>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace {

constexpr int QPx = 396;
constexpr int QRowBytes = (QPx + 7) / 8;
constexpr int QStride = 1 + QRowBytes;
const char* QPayload = "https://example.com/bench";

void putBE32(std::string& out, uint32_t v)
{
    out.push_back(static_cast<char>((v >> 24) & 0xff));
    out.push_back(static_cast<char>((v >> 16) & 0xff));
    out.push_back(static_cast<char>((v >> 8) & 0xff));
    out.push_back(static_cast<char>(v & 0xff));
}

uint8_t gfMul(uint8_t x, uint8_t y)
{
    int z = 0;
    for (int i = 7; i >= 0; --i) {
        z = (z << 1) ^ ((z >> 7) * 0x11d);
        if (y & (1 << i)) z ^= x;
    }
    return static_cast<uint8_t>(z);
}

std::array<uint8_t, 16> divisor()
{
    std::array<uint8_t, 16> res{};
    res[15] = 1;
    uint8_t root = 1;
    for (int i = 0; i < 16; ++i) {
        for (int j = 0; j < 16; ++j) {
            res[j] = gfMul(res[j], root);
            if (j + 1 < 16) res[j] ^= res[j + 1];
        }
        root = gfMul(root, 2);
    }
    return res;
}

std::array<uint8_t, 16> remainder(const uint8_t* data, size_t len,
                                  const std::array<uint8_t, 16>& div)
{
    std::array<uint8_t, 16> res{};
    for (size_t k = 0; k < len; ++k) {
        uint8_t factor = data[k] ^ res[0];
        for (int i = 0; i < 15; ++i) res[i] = res[i + 1];
        res[15] = 0;
        for (int i = 0; i < 16; ++i) res[i] ^= gfMul(div[i], factor);
    }
    return res;
}

std::array<uint8_t, 44> codewords()
{
    const char* payload = QPayload;
    size_t plen = strlen(payload);
    std::array<uint8_t, 224> bits{};
    int blen = 0;
    auto appendBits = [&](int v, int n) {
        for (int k = n - 1; k >= 0; --k) {
            bits[blen++] = static_cast<uint8_t>((v >> k) & 1);
        }
    };
    appendBits(0x4, 4);
    appendBits(static_cast<int>(plen), 8);
    for (size_t i = 0; i < plen; ++i) appendBits(static_cast<unsigned char>(payload[i]), 8);
    for (int t = 0; t < 4 && blen < 224; ++t) bits[blen++] = 0;
    while (blen % 8 != 0) bits[blen++] = 0;
    std::array<uint8_t, 28> dc{};
    int full = blen / 8;
    for (int i = 0; i < full; ++i) {
        uint8_t v = 0;
        for (int j = 0; j < 8; ++j) v = static_cast<uint8_t>((v << 1) | bits[i * 8 + j]);
        dc[i] = v;
    }
    const uint8_t pads[2] = {0xec, 0x11};
    for (int pos = full, k = 0; pos < 28; ++pos, ++k) dc[pos] = pads[k % 2];
    std::array<uint8_t, 44> out{};
    for (int i = 0; i < 28; ++i) out[i] = dc[i];
    auto rem = remainder(dc.data(), dc.size(), divisor());
    for (int i = 0; i < 16; ++i) out[28 + i] = rem[i];
    return out;
}

struct QrBuilder {
    bool modules[25][25]{};
    bool isFunc[25][25]{};
    void setFunc(int x, int y, bool dark)
    {
        if (x < 0 || y < 0 || x >= 25 || y >= 25) return;
        modules[y][x] = dark;
        isFunc[y][x] = true;
    }
    static int iabs(int v) { return v < 0 ? -v : v; }
    void finder(int cx, int cy)
    {
        for (int dy = -4; dy <= 4; ++dy) {
            for (int dx = -4; dx <= 4; ++dx) {
                int adx = iabs(dx), ady = iabs(dy);
                int dist = adx > ady ? adx : ady;
                setFunc(cx + dx, cy + dy, dist != 2 && dist != 4);
            }
        }
    }
    void alignment(int cx, int cy)
    {
        for (int dy = -2; dy <= 2; ++dy) {
            for (int dx = -2; dx <= 2; ++dx) {
                int adx = iabs(dx), ady = iabs(dy);
                int dist = adx > ady ? adx : ady;
                setFunc(cx + dx, cy + dy, dist != 1);
            }
        }
    }
    void format(int mask)
    {
        int rem = mask;
        for (int k = 0; k < 10; ++k) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        int bits = ((mask << 10) | rem) ^ 0x5412;
        auto bit = [&](int i) { return ((bits >> i) & 1) != 0; };
        for (int i = 0; i < 6; ++i) setFunc(8, i, bit(i));
        setFunc(8, 7, bit(6));
        setFunc(8, 8, bit(7));
        setFunc(7, 8, bit(8));
        for (int i = 9; i < 15; ++i) setFunc(14 - i, 8, bit(i));
        for (int i = 0; i < 8; ++i) setFunc(24 - i, 8, bit(i));
        for (int i = 8; i < 15; ++i) setFunc(8, 25 - 15 + i, bit(i));
        setFunc(8, 25 - 8, true);
    }
};

void buildMatrix(bool modules[25][25])
{
    constexpr int n = 25;
    QrBuilder q;
    for (int i = 0; i < n; ++i) {
        bool even = (i % 2 == 0);
        q.setFunc(6, i, even);
        q.setFunc(i, 6, even);
    }
    q.finder(3, 3);
    q.finder(21, 3);
    q.finder(3, 21);
    q.alignment(18, 18);
    q.format(0);
    auto cws = codewords();
    std::array<uint8_t, 352> bitStream{};
    int bpos = 0;
    for (uint8_t b : cws) {
        for (int k = 7; k >= 0; --k) bitStream[bpos++] = (b >> k) & 1;
    }
    int idx = 0;
    for (int right = 24; right >= 1; right -= 2) {
        if (right == 6) right = 5;
        for (int vert = 0; vert < n; ++vert) {
            for (int j = 0; j < 2; ++j) {
                int x = right - j;
                bool upward = ((right + 1) & 2) == 0;
                int y = upward ? n - 1 - vert : vert;
                if (!q.isFunc[y][x] && idx < 352) {
                    q.modules[y][x] = bitStream[idx++] == 1;
                }
            }
        }
    }
    for (int y = 0; y < n; ++y) {
        for (int x = 0; x < n; ++x) {
            if (!q.isFunc[y][x] && ((x + y) % 2 == 0)) {
                q.modules[y][x] = !q.modules[y][x];
            }
        }
    }
    q.format(0);
    for (int y = 0; y < n; ++y)
        for (int x = 0; x < n; ++x) modules[y][x] = q.modules[y][x];
}

std::string buildPng()
{
    bool bmp[25][25];
    buildMatrix(bmp);
    constexpr int scale = 12;
    std::vector<uint8_t> raw(static_cast<size_t>(QStride) * QPx, 0);
    std::array<uint8_t, QRowBytes> white{};
    white.fill(0xff);
    int tail = QRowBytes * 8 - QPx;
    white[QRowBytes - 1] = static_cast<uint8_t>(0xff << tail);
    std::array<uint8_t, QRowBytes> row{};
    for (int mr = 0; mr < 33; ++mr) {
        row = white;
        int mi = mr - 4;
        if (mi >= 0 && mi < 25) {
            for (int mx = 0; mx < 25; ++mx) {
                if (bmp[mi][mx]) {
                    int base = (mx + 4) * scale;
                    for (int x = base; x < base + scale; ++x) {
                        row[x >> 3] &= static_cast<uint8_t>(~(0x80 >> (x & 7)));
                    }
                }
            }
        }
        for (int dy = 0; dy < scale; ++dy) {
            size_t off = static_cast<size_t>(mr * scale + dy) * QStride;
            raw[off] = 0;
            memcpy(raw.data() + off + 1, row.data(), QRowBytes);
        }
    }

    uLongf compBound = compressBound(static_cast<uLong>(raw.size()));
    std::vector<uint8_t> comp(compBound);
    uLongf compLen = compBound;
    if (compress2(comp.data(), &compLen, raw.data(),
                  static_cast<uLong>(raw.size()), Z_BEST_SPEED) != Z_OK) {
        return {};
    }

    std::string png;
    png.reserve(static_cast<size_t>(compLen) + 8 + 25 + 12 + 12);
    png.append("\x89PNG\r\n\x1a\n", 8);
    // IHDR
    {
        std::string chunk;
        putBE32(chunk, 13);
        chunk += "IHDR";
        uint8_t data[13] = {0, 0, 1, 0x8c, 0, 0, 1, 0x8c, 1, 0, 0, 0, 0};
        chunk.append(reinterpret_cast<char*>(data), 13);
        uLong crc = crc32(0L, Z_NULL, 0);
        crc = crc32(crc, reinterpret_cast<const Bytef*>(chunk.data() + 4), 4 + 13);
        putBE32(chunk, static_cast<uint32_t>(crc));
        png += chunk;
    }
    // IDAT
    {
        std::string chunk;
        putBE32(chunk, static_cast<uint32_t>(compLen));
        chunk += "IDAT";
        chunk.append(reinterpret_cast<char*>(comp.data()), compLen);
        uLong crc = crc32(0L, Z_NULL, 0);
        crc = crc32(crc, reinterpret_cast<const Bytef*>(chunk.data() + 4),
                    4 + static_cast<uInt>(compLen));
        putBE32(chunk, static_cast<uint32_t>(crc));
        png += chunk;
    }
    png.append("\x00\x00\x00\x00IEND\xae\x42\x60\x82", 12);
    return png;
}

}  // namespace

void handleQr(const HttpRequestPtr&,
              std::function<void(const HttpResponsePtr&)>&& cb)
{
    std::string png = buildPng();
    if (png.empty()) {
        cb(jsonResp("{\"error\":\"png error\"}", 500));
        return;
    }
    cb(rawResp(png, "image/png"));
}
