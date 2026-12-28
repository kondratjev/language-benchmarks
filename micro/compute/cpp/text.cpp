#define _GNU_SOURCE 1
#include "bench.h"

#include <msgpack.hpp>
#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>
#include <valijson/adapters/rapidjson_adapter.hpp>
#include <valijson/schema.hpp>
#include <valijson/schema_parser.hpp>
#include <valijson/validator.hpp>
#define PCRE2_CODE_UNIT_WIDTH 8
#include <pcre2.h>

#include <cmath>
#include <cstdint>
#include <ctime>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <string>
#include <string_view>
#include <vector>

// Text workloads: regex, JSON, MessagePack, NDJSON, HTML, base64, URL, datetime, jsonschema.

static const char* REGEX_PATTERN = "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$";
static const char* REGEX_INPUTS[] = {
    "alice@example.com",
    "bob.smith+tag@sub.example.co.uk",
    "not-an-email",
    "user@localhost",
    "USER@EXAMPLE.COM",
    "a@b.cd",
    "a@b.c",
    "first.last@domain.io",
    "first..last@domain.io",
    "user@domain..com",
    "user@-domain.com",
    "test_123@example.org",
    "test@sub-domain.example.com",
    " space@example.com",
    "user@example.com ",
    "plainaddress",
};

void regexBench()
{
    int errCode = 0;
    PCRE2_SIZE errOff = 0;
    pcre2_code* re = pcre2_compile(
        reinterpret_cast<PCRE2_SPTR>(REGEX_PATTERN), PCRE2_ZERO_TERMINATED, 0,
        &errCode, &errOff, nullptr);
    if (!re) {
        PCRE2_UCHAR buf[256];
        pcre2_get_error_message(errCode, buf, sizeof(buf));
        std::fprintf(stderr, "pcre2 compile failed at %zu: %s\n", (size_t)errOff, (char*)buf);
        std::exit(1);
    }
    pcre2_match_data* md = pcre2_match_data_create_from_pattern(re, nullptr);
    constexpr int ITERS = 100000;
    int count = 0;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        for (const char* s : REGEX_INPUTS) {
            int rc = pcre2_match(re, reinterpret_cast<PCRE2_SPTR>(s), strlen(s),
                                 0, 0, md, nullptr);
            if (rc >= 0) ++count;
        }
    }
    pcre2_match_data_free(md);
    pcre2_code_free(re);
    report("regex", elapsedMs(), std::to_string(count));
}

static const char* PAYLOAD =
    R"({"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]})";

void jsonBench()
{
    constexpr int ITERS = 100000;
    int64_t acc = 0;
    rapidjson::Document doc;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        doc.Parse(PAYLOAD);
        rapidjson::StringBuffer sb;
        rapidjson::Writer<rapidjson::StringBuffer> w(sb);
        doc.Accept(w);
        acc += static_cast<int64_t>(sb.GetSize()) +
               doc["meta"]["level"].GetInt64();
    }
    report("json", elapsedMs(), std::to_string(acc));
}

struct BenchMeta {
    std::string region;
    int level;
    std::vector<std::string> notes;
    MSGPACK_DEFINE_MAP(region, level, notes);
};
struct BenchPayload {
    int id;
    std::string name;
    bool active;
    double score;
    std::vector<std::string> tags;
    BenchMeta meta;
    std::vector<int> values;
    MSGPACK_DEFINE_MAP(id, name, active, score, tags, meta, values);
};

void msgpackBench()
{
    BenchPayload sample{12345, "benchmark-user", true, 98.5,
                        {"alpha", "beta", "gamma"},
                        {"eu-west-1", 7, {"one", "two", "three"}},
                        {1, 2, 3, 4, 5, 6, 7, 8, 9, 10}};
    msgpack::sbuffer seed;
    msgpack::pack(seed, sample);
    constexpr int ITERS = 200000;
    int64_t acc = 0;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        auto oh = msgpack::unpack(seed.data(), seed.size());
        BenchPayload v;
        oh.get().convert(v);
        msgpack::sbuffer out;
        msgpack::pack(out, v);
        int valuesSum = 0;
        for (int x : v.values) valuesSum += x;
        acc += static_cast<int64_t>(out.size()) + v.id + v.meta.level + valuesSum;
    }
    report("msgpack", elapsedMs(), std::to_string(acc));
}

void ndjsonBench(const std::string& path)
{
    std::ifstream in(path, std::ios::binary);
    if (!in) {
        std::fprintf(stderr, "cannot open %s\n", path.c_str());
        std::exit(1);
    }
    uint64_t matched = 0, idSum = 0, latSum = 0;
    std::string line;
    line.reserve(256);
    rapidjson::Document ev;
    begin();
    while (std::getline(in, line)) {
        ev.Parse(line.data(), line.size());
        if (ev.HasParseError()) {
            std::fprintf(stderr, "ndjson parse error\n");
            std::exit(1);
        }
        if (ev["ok"].GetBool() && ev["status"].GetInt() < 500) {
            ++matched;
            idSum += ev["id"].GetUint64();
            latSum += static_cast<uint64_t>(
                std::llround(ev["latency_ms"].GetDouble() * 100.0));
        }
    }
    report("ndjson", elapsedMs(),
           std::to_string(matched) + ":" + std::to_string(idSum) + ":" + std::to_string(latSum));
}

static bool utf8Valid(const uint8_t* s, size_t len)
{
    size_t i = 0;
    while (i < len) {
        uint8_t c = s[i];
        if (c < 0x80) { ++i; continue; }
        int n = 0;
        uint32_t cp = 0;
        if ((c & 0xE0) == 0xC0) { n = 1; cp = c & 0x1F; }
        else if ((c & 0xF0) == 0xE0) { n = 2; cp = c & 0x0F; }
        else if ((c & 0xF8) == 0xF0) { n = 3; cp = c & 0x07; }
        else return false;
        if (i + n >= len) return false;
        for (int k = 1; k <= n; ++k) {
            uint8_t cc = s[i + k];
            if ((cc & 0xC0) != 0x80) return false;
            cp = (cp << 6) | (cc & 0x3F);
        }
        if ((n == 1 && cp < 0x80) || (n == 2 && cp < 0x800) ||
            (n == 3 && cp < 0x10000) || cp > 0x10FFFF ||
            (cp >= 0xD800 && cp <= 0xDFFF)) return false;
        i += n + 1;
    }
    return true;
}

static const uint8_t HTML_PATTERN[32] = {
    97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208,
    178, 208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32};

void htmlBench()
{
    constexpr size_t HTML_BYTES = 65536;
    constexpr int ITERS = 1000;
    std::vector<uint8_t> input;
    input.reserve(HTML_BYTES);
    while (input.size() < HTML_BYTES)
        input.insert(input.end(), HTML_PATTERN, HTML_PATTERN + 32);
    std::vector<uint8_t> out;
    out.reserve(HTML_BYTES * 2);
    begin();
    for (int i = 0; i < ITERS; ++i) {
        if (!utf8Valid(input.data(), input.size())) {
            std::fprintf(stderr, "utf8 failed\n");
            std::exit(1);
        }
        out.clear();
        for (uint8_t b : input) {
            switch (b) {
                case '&': out.insert(out.end(), {'&', 'a', 'm', 'p', ';'}); break;
                case '<': out.insert(out.end(), {'&', 'l', 't', ';'}); break;
                case '>': out.insert(out.end(), {'&', 'g', 't', ';'}); break;
                case '"': out.insert(out.end(), {'&', 'q', 'u', 'o', 't', ';'}); break;
                case '\'': out.insert(out.end(), {'&', '#', '3', '9', ';'}); break;
                default: out.push_back(b);
            }
        }
    }
    uint32_t checksum = fnv1a(out.data(), out.size(), 1);
    report("html", elapsedMs(), std::to_string(checksum));
}

static const char* B64_TBL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static std::string b64Encode(const std::vector<uint8_t>& data)
{
    std::string out;
    out.reserve((data.size() + 2) / 3 * 4);
    size_t i = 0;
    for (; i + 3 <= data.size(); i += 3) {
        uint32_t v = (uint32_t(data[i]) << 16) | (uint32_t(data[i + 1]) << 8) | data[i + 2];
        out.push_back(B64_TBL[(v >> 18) & 63]);
        out.push_back(B64_TBL[(v >> 12) & 63]);
        out.push_back(B64_TBL[(v >> 6) & 63]);
        out.push_back(B64_TBL[v & 63]);
    }
    if (i + 1 == data.size()) {
        uint32_t v = uint32_t(data[i]) << 16;
        out.push_back(B64_TBL[(v >> 18) & 63]);
        out.push_back(B64_TBL[(v >> 12) & 63]);
        out += "==";
    } else if (i + 2 == data.size()) {
        uint32_t v = (uint32_t(data[i]) << 16) | (uint32_t(data[i + 1]) << 8);
        out.push_back(B64_TBL[(v >> 18) & 63]);
        out.push_back(B64_TBL[(v >> 12) & 63]);
        out.push_back(B64_TBL[(v >> 6) & 63]);
        out.push_back('=');
    }
    return out;
}

static bool b64Decode(const std::string& s, std::vector<uint8_t>& out)
{
    auto val = [](char c) -> int {
        if (c >= 'A' && c <= 'Z') return c - 'A';
        if (c >= 'a' && c <= 'z') return c - 'a' + 26;
        if (c >= '0' && c <= '9') return c - '0' + 52;
        if (c == '+') return 62;
        if (c == '/') return 63;
        return -1;
    };
    out.clear();
    out.reserve(s.size() / 4 * 3);
    uint32_t buf = 0;
    int bits = 0;
    for (char c : s) {
        if (c == '=') continue;
        int v = val(c);
        if (v < 0) return false;
        buf = (buf << 6) | uint32_t(v);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out.push_back(uint8_t((buf >> bits) & 0xff));
        }
    }
    return true;
}

void base64Bench()
{
    constexpr size_t B64_BYTES = 65536;
    constexpr int ITERS = 200;
    std::vector<uint8_t> buf(B64_BYTES);
    for (size_t i = 0; i < B64_BYTES; ++i) buf[i] = uint8_t(i * 31 + 7);
    uint64_t acc = 0;
    begin();
    for (int i = 0; i < ITERS; ++i) {
        std::string enc = b64Encode(buf);
        std::vector<uint8_t> dec;
        if (!b64Decode(enc, dec) || dec.size() != buf.size() ||
            dec[0] != buf[0] || dec.back() != buf.back()) {
            std::fprintf(stderr, "base64 failed\n");
            std::exit(1);
        }
        acc += enc.size() + uint64_t(enc[0]) + uint64_t(enc.back()) +
               dec[0] + dec.back();
    }
    report("base64", elapsedMs(), std::to_string(acc));
}

static int hexVal(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static std::string urlDecode(std::string_view s, bool plusAsSpace)
{
    std::string out;
    out.reserve(s.size());
    for (size_t i = 0; i < s.size(); ++i) {
        char c = s[i];
        if (c == '%' && i + 2 < s.size() && hexVal(s[i + 1]) >= 0 && hexVal(s[i + 2]) >= 0) {
            out.push_back(char((hexVal(s[i + 1]) << 4) | hexVal(s[i + 2])));
            i += 2;
        } else if (plusAsSpace && c == '+') {
            out.push_back(' ');
        } else {
            out.push_back(c);
        }
    }
    return out;
}

static uint64_t parseUrl(const std::string& target)
{
    uint64_t acc = 0;
    auto schemePos = target.find("://");
    std::string scheme = schemePos == std::string::npos ? "" : target.substr(0, schemePos);
    size_t pos = schemePos == std::string::npos ? 0 : schemePos + 3;
    size_t pathStart = target.find('/', pos);
    std::string authority = target.substr(pos, pathStart == std::string::npos ? std::string::npos : pathStart - pos);
    std::string host = authority;
    int port = 0;
    auto cpos = authority.rfind(':');
    if (cpos != std::string::npos) {
        host = authority.substr(0, cpos);
        try { port = std::stoi(authority.substr(cpos + 1)); } catch (...) { port = 0; }
    }
    std::string pathAndQuery = pathStart == std::string::npos ? "" : target.substr(pathStart);
    std::string path = pathAndQuery;
    std::string query;
    auto qpos = pathAndQuery.find('?');
    if (qpos != std::string::npos) {
        path = pathAndQuery.substr(0, qpos);
        query = pathAndQuery.substr(qpos + 1);
    }
    acc += scheme.size() + host.size() + static_cast<uint64_t>(port) + path.size();
    auto addQuery = [&](const std::string& q) {
        size_t p = 0;
        while (p <= q.size()) {
            size_t amp = q.find('&', p);
            if (amp == std::string::npos) amp = q.size();
            std::string_view pair(q.data() + p, amp - p);
            if (!pair.empty()) {
                size_t eq = pair.find('=');
                std::string_view k = eq == std::string_view::npos ? pair : pair.substr(0, eq);
                std::string_view v = eq == std::string_view::npos ? std::string_view() : pair.substr(eq + 1);
                acc += urlDecode(k, true).size() + urlDecode(v, true).size();
            }
            if (amp == q.size()) break;
            p = amp + 1;
        }
    };
    if (!query.empty()) addQuery(query);
    return acc;
}

void urlBench()
{
    static const char* TARGETS[] = {
        "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
        "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
        "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
        "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
        "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
        "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
        "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
        "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
    };
    static const char* FORMS[] = {
        "page=2&limit=50&sort=clicks&filter=active",
        "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
        "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
        "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    };
    uint64_t acc = 0;
    begin();
    for (int it = 0; it < 2000; ++it) {
        for (const char* t : TARGETS) acc += parseUrl(t);
        for (const char* f : FORMS) {
            size_t p = 0;
            std::string_view q(f);
            while (p <= q.size()) {
                size_t amp = q.find('&', p);
                if (amp == std::string_view::npos) amp = q.size();
                std::string_view pair = q.substr(p, amp - p);
                if (!pair.empty()) {
                    size_t eq = pair.find('=');
                    std::string_view k = eq == std::string_view::npos ? pair : pair.substr(0, eq);
                    std::string_view v = eq == std::string_view::npos ? std::string_view() : pair.substr(eq + 1);
                    acc += urlDecode(k, true).size() + urlDecode(v, true).size();
                }
                if (amp == q.size()) break;
                p = amp + 1;
            }
        }
    }
    report("url", elapsedMs(), std::to_string(acc));
}

void datetimeBench()
{
    int64_t acc = 0;
    begin();
    for (int i = 0; i < 10000; ++i) {
        int64_t epoch = 1700000000LL + int64_t(i) * 10007;
        std::time_t t = static_cast<std::time_t>(epoch);
        std::tm tm{};
        gmtime_r(&t, &tm);
        char buf[32];
        std::strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &tm);
        std::tm parsed{};
        if (!strptime(buf, "%Y-%m-%dT%H:%M:%SZ", &parsed)) {
            std::fprintf(stderr, "datetime parse failed\n");
            std::exit(1);
        }
        acc += static_cast<int64_t>(timegm(&parsed));
    }
    report("datetime", elapsedMs(), std::to_string(acc));
}

static const char* JSON_SCHEMA_DOC =
    R"({"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false})";

void jsonschemaBench()
{
    rapidjson::Document schemaDoc;
    schemaDoc.Parse(JSON_SCHEMA_DOC);
    if (schemaDoc.HasParseError()) {
        std::fprintf(stderr, "schema parse error\n");
        std::exit(1);
    }
    valijson::adapters::RapidJsonAdapter schemaAdapter(schemaDoc);
    valijson::Schema schema;
    valijson::SchemaParser parser;
    parser.populateSchema(schemaAdapter, schema);
    valijson::Validator validator;
    int valid = 0;
    char buf[256];
    begin();
    for (int i = 0; i < 2000; ++i) {
        std::string name = "user-" + std::to_string(i);
        int score = i % 101;
        std::string tags = "[\"t" + std::to_string(i % 7) + "\"]";
        std::string child = (i % 2 == 0) ? "{\"flag\":true}" : "{\"flag\":false}";
        const char* docFmt = "{\"id\":%d,\"name\":\"%s\",\"score\":%d,\"tags\":%s,\"child\":%s}";
        switch (i % 5) {
            case 1: score = 150; break;
            case 2: name = "BAD NAME"; break;
            case 3: docFmt = "{\"id\":%d,\"name\":\"%s\",\"score\":%d,\"child\":%s}"; break;
            case 4: child = "{\"flag\":\"yes\"}"; break;
        }
        std::string docStr;
        if (i % 5 == 3) {
            int n = std::snprintf(buf, sizeof(buf), docFmt, i, name.c_str(), score, child.c_str());
            docStr.assign(buf, static_cast<size_t>(n));
        } else {
            int n = std::snprintf(buf, sizeof(buf), docFmt, i, name.c_str(), score, tags.c_str(), child.c_str());
            docStr.assign(buf, static_cast<size_t>(n));
        }
        rapidjson::Document doc;
        doc.Parse(docStr.c_str(), docStr.size());
        if (doc.HasParseError()) {
            std::fprintf(stderr, "doc parse error\n");
            std::exit(1);
        }
        valijson::adapters::RapidJsonAdapter adapter(doc);
        if (validator.validate(schema, adapter, nullptr)) ++valid;
    }
    report("jsonschema", elapsedMs(), std::to_string(valid));
}
