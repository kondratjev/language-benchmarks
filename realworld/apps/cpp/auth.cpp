#include "app.h"

#include <jwt.h>

#include <chrono>
#include <string>

namespace {

const std::string& jwtSecret()
{
    static const std::string secret =
        envOr("JWT_SECRET", "realworld-secret-2026-32-bytes-key");
    return secret;
}

std::string makeToken()
{
    const std::string& secret = jwtSecret();
    jwt_t* jwt = nullptr;
    if (jwt_new(&jwt) != 0) return "";
    long long now = std::chrono::duration_cast<std::chrono::seconds>(
                        std::chrono::system_clock::now().time_since_epoch())
                        .count();
    int rc = jwt_set_alg(jwt, JWT_ALG_HS256,
                         reinterpret_cast<const unsigned char*>(secret.data()),
                         static_cast<int>(secret.size()));
    if (rc == 0) rc = jwt_add_grant(jwt, "sub", "bench");
    if (rc == 0) rc = jwt_add_grant_int(jwt, "exp", 4102444800L);
    if (rc == 0) rc = jwt_add_grant_int(jwt, "iat", static_cast<long>(now));
    char* encoded = rc == 0 ? jwt_encode_str(jwt) : nullptr;
    std::string token = encoded ? encoded : "";
    if (encoded) jwt_free_str(encoded);
    jwt_free(jwt);
    return token;
}

std::string authHeader(const HttpRequestPtr& req)
{
    std::string h = req->getHeader("authorization");
    if (h.empty()) h = req->getHeader("Authorization");
    return h;
}
}  // namespace

void handleAuthToken(const HttpRequestPtr&,
                     std::function<void(const HttpResponsePtr&)>&& cb)
{
    std::string token = makeToken();
    if (token.empty()) {
        cb(jsonResp("{\"error\":\"jwt error\"}", 500));
        return;
    }
    cb(jsonResp("{\"token\":\"" + token + "\"}"));
}

void handleAuthVerify(const HttpRequestPtr& req,
                      std::function<void(const HttpResponsePtr&)>&& cb)
{
    std::string auth = authHeader(req);
    if (auth.size() < 8 || auth.compare(0, 7, "Bearer ") != 0) {
        cb(jsonResp("{\"error\":\"unauthorized\"}", 401));
        return;
    }
    const std::string& secret = jwtSecret();
    jwt_t* jwt = nullptr;
    if (jwt_decode(&jwt, auth.c_str() + 7,
                   reinterpret_cast<const unsigned char*>(secret.data()),
                   static_cast<int>(secret.size())) != 0) {
        cb(jsonResp("{\"error\":\"unauthorized\"}", 401));
        return;
    }
    long long now = std::chrono::duration_cast<std::chrono::seconds>(
                        std::chrono::system_clock::now().time_since_epoch())
                        .count();
    const char* sub = jwt_get_grant(jwt, "sub");
    long exp = jwt_get_grant_int(jwt, "exp");
    bool ok = jwt_get_alg(jwt) == JWT_ALG_HS256 && sub && *sub && exp > now;
    std::string subStr = ok ? sub : "";
    jwt_free(jwt);
    if (!ok) {
        cb(jsonResp("{\"error\":\"unauthorized\"}", 401));
        return;
    }
    cb(jsonResp("{\"ok\":true,\"sub\":\"" + jsonEscape(subStr) + "\"}"));
}
