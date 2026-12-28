#include "app.h"

#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/sha.h>

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>

#include <unistd.h>

namespace {

std::vector<unsigned char> toBytes(const unsigned char* p, size_t n)
{
    return std::vector<unsigned char>(p, p + n);
}

std::vector<unsigned char> hmacSha256(const std::vector<unsigned char>& key,
                                      const std::string& data)
{
    unsigned char out[EVP_MAX_MD_SIZE];
    unsigned int outLen = 0;
    HMAC(EVP_sha256(), key.data(), static_cast<int>(key.size()),
         reinterpret_cast<const unsigned char*>(data.data()), data.size(),
         out, &outLen);
    return toBytes(out, outLen);
}

std::string hexStr(const unsigned char* data, size_t len)
{
    static const char* hex = "0123456789abcdef";
    std::string s;
    s.resize(len * 2);
    for (size_t i = 0; i < len; ++i) {
        s[2 * i] = hex[data[i] >> 4];
        s[2 * i + 1] = hex[data[i] & 0xf];
    }
    return s;
}

std::string sha256Hex(const std::string& data)
{
    unsigned char md[EVP_MAX_MD_SIZE];
    unsigned int len = 0;
    EVP_Digest(data.data(), data.size(), md, &len, EVP_sha256(), nullptr);
    return hexStr(md, len);
}

std::string urlHost(const std::string& url)
{
    auto pos = url.find("://");
    size_t start = pos == std::string::npos ? 0 : pos + 3;
    size_t end = url.find('/', start);
    if (end == std::string::npos) end = url.size();
    return url.substr(start, end - start);
}

size_t writeAllAt(int fd, const char* data, size_t len)
{
    size_t off = 0;
    while (off < len) {
        ssize_t n = pwrite(fd, data + off, len - off, off);
        if (n <= 0) break;
        off += static_cast<size_t>(n);
    }
    return off;
}

HttpRequestPtr makeS3Request(const std::string& method, const std::string& key,
                             std::string payload)
{
    const auto& st = state();
    std::string path = "/" + st.s3Bucket + "/" + key;
    std::string host = urlHost(st.s3Endpoint);

    time_t now = time(nullptr);
    struct tm gmt;
    gmtime_r(&now, &gmt);
    char amzDate[32], dateOnly[16];
    strftime(amzDate, sizeof(amzDate), "%Y%m%dT%H%M%SZ", &gmt);
    strftime(dateOnly, sizeof(dateOnly), "%Y%m%d", &gmt);

    std::string payloadHash = sha256Hex(payload);
    std::string canonicalHeaders = "host:" + host + "\n" +
        "x-amz-content-sha256:" + payloadHash + "\n" +
        "x-amz-date:" + std::string(amzDate) + "\n";
    std::string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
    std::string canonicalRequest = method + "\n" + path + "\n\n" +
        canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHash;
    std::string scope = std::string(dateOnly) + "/" + st.s3Region + "/s3/aws4_request";
    std::string stringToSign = "AWS4-HMAC-SHA256\n" + std::string(amzDate) + "\n" +
        scope + "\n" + sha256Hex(canonicalRequest);

    std::string kSecret = "AWS4" + st.s3Secret;
    auto kDate = hmacSha256(toBytes(reinterpret_cast<const unsigned char*>(kSecret.data()), kSecret.size()), dateOnly);
    auto kRegion = hmacSha256(kDate, st.s3Region);
    auto kService = hmacSha256(kRegion, "s3");
    auto kSigning = hmacSha256(kService, "aws4_request");
    auto sigBytes = hmacSha256(kSigning, stringToSign);
    std::string signature = hexStr(sigBytes.data(), sigBytes.size());
    std::string authorization = "AWS4-HMAC-SHA256 Credential=" + st.s3Access +
        "/" + scope + ", SignedHeaders=" + signedHeaders + ", Signature=" + signature;

    auto req = HttpRequest::newHttpRequest();
    req->setMethod(method == "PUT" ? Put : Get);
    req->setPath(path);
    req->addHeader("Host", host);
    req->addHeader("x-amz-content-sha256", payloadHash);
    req->addHeader("x-amz-date", amzDate);
    req->addHeader("Authorization", authorization);
    if (method == "PUT") req->setBody(std::move(payload));
    return req;
}

HttpClientPtr nextS3Client()
{
    auto& st = state();
    if (st.s3Clients.empty()) return nullptr;
    size_t i = st.s3Next.fetch_add(1, std::memory_order_relaxed) % st.s3Clients.size();
    return st.s3Clients[i];
}

Task<bool> s3PutCoro(const std::string& key, const std::string& body)
{
    try {
        auto client = nextS3Client();
        if (!client) co_return false;
        auto resp = co_await client->sendRequestCoro(makeS3Request("PUT", key, body), 10.0);
        int status = resp ? static_cast<int>(resp->getStatusCode()) : 0;
        co_return status >= 200 && status < 300;
    } catch (...) {
        co_return false;
    }
}

Task<bool> s3GetCoro(const std::string& key, std::string& out)
{
    try {
        auto client = nextS3Client();
        if (!client) co_return false;
        auto resp = co_await client->sendRequestCoro(makeS3Request("GET", key, ""), 10.0);
        int status = resp ? static_cast<int>(resp->getStatusCode()) : 0;
        if (status < 200 || status >= 300) co_return false;
        out = resp->body();
        co_return true;
    } catch (...) {
        co_return false;
    }
}

}  // namespace

void handleUpload(const HttpRequestPtr& req,
                  std::function<void(const HttpResponsePtr&)>&& cb)
{
    MultiPartParser parser;
    if (parser.parse(req) != 0) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    const auto& uploaded = parser.getFiles();
    if (uploaded.empty()) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    uint64_t slot = state().uploadCounter.fetch_add(1) % 64;
    size_t totalBytes = 0;
    for (size_t i = 0; i < uploaded.size(); ++i) {
        std::string_view data = uploaded[i].fileContent();
        if (i < 2) {
            int fd = state().uploadFds[slot * 2 + i];
            ftruncate(fd, static_cast<off_t>(data.size()));
            if (writeAllAt(fd, data.data(), data.size()) != data.size()) {
                cb(jsonResp("{\"error\":\"write error\"}", 500));
                return;
            }
        }
        totalBytes += data.size();
    }
    cb(jsonResp("{\"ok\":true,\"files\":" + std::to_string(uploaded.size()) +
                ",\"bytes\":" + std::to_string(totalBytes) + "}"));
}

Task<HttpResponsePtr> createMediaCoro(HttpRequestPtr req)
{
    std::string body(req->body());
    if (body.size() > (4u << 20)) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    std::string key = "media-" + std::to_string(getpid()) + "-" +
                      std::to_string(state().mediaCounter.fetch_add(1) + 1) + ".bin";
    if (!co_await s3PutCoro(key, body)) {
        co_return jsonResp("{\"error\":\"s3 error\"}", 500);
    }
    std::string bytesStr = std::to_string(body.size());
    try {
        auto db = dbClient();
        co_await db->execSqlCoro(
            "INSERT INTO media(object_key, bytes) VALUES ($1, $2)",
            key, bytesStr);
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
    co_return jsonResp("{\"ok\":true,\"bytes\":" + bytesStr + "}");
}

Task<HttpResponsePtr> readMediaCoro(HttpRequestPtr req)
{
    (void)req;
    std::string data;
    if (!co_await s3GetCoro("media-fixture.bin", data)) {
        co_return jsonResp("{\"error\":\"s3 error\"}", 500);
    }
    co_return rawResp(std::move(data), "application/octet-stream");
}

void handleStream(const HttpRequestPtr&,
                  std::function<void(const HttpResponsePtr&)>&& cb)
{
    cb(rawResp(state().streamBody, "application/octet-stream"));
}
