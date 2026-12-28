#include "app.h"

#include <argon2.h>
#include <crypt.h>
#include <nlohmann/json.hpp>
#include <openssl/rand.h>

#include <cstring>
#include <memory>
#include <semaphore>
#include <string>

using json = nlohmann::json;

namespace {
std::counting_semaphore<8>& semSlot()
{
    static std::counting_semaphore<8> sem{8};
    return sem;
}

struct SemGuard {
    std::counting_semaphore<8>& sem;
    explicit SemGuard(std::counting_semaphore<8>& s) : sem(s) { sem.acquire(); }
    ~SemGuard() { sem.release(); }
};

std::string parsePassword(const HttpRequestPtr& req, bool& ok)
{
    ok = false;
    try {
        json in = json::parse(req->body());
        if (in.is_object() && in.contains("password") && in["password"].is_string()) {
            std::string p = in["password"].get<std::string>();
            if (!p.empty()) {
                ok = true;
                return p;
            }
        }
    } catch (...) {
    }
    return {};
}

}  // namespace

void handlePassword(const HttpRequestPtr& req,
                    std::function<void(const HttpResponsePtr&)>&& cb)
{
    bool ok = false;
    std::string pwd = parsePassword(req, ok);
    if (!ok) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    unsigned char rnd[16];
    if (RAND_bytes(rnd, sizeof(rnd)) != 1) {
        cb(jsonResp("{\"error\":\"hash error\"}", 500));
        return;
    }
    char salt[CRYPT_GENSALT_OUTPUT_SIZE];
    if (!crypt_gensalt_rn("$2b$", 10, reinterpret_cast<const char*>(rnd),
                          sizeof(rnd), salt, sizeof(salt))) {
        cb(jsonResp("{\"error\":\"hash error\"}", 500));
        return;
    }
    auto data = std::make_unique<crypt_data>();
    char* hash = crypt_r(pwd.c_str(), salt, data.get());
    if (!hash) {
        cb(jsonResp("{\"error\":\"hash error\"}", 500));
        return;
    }
    std::string h(hash);
    auto data2 = std::make_unique<crypt_data>();
    char* check = crypt_r(pwd.c_str(), h.c_str(), data2.get());
    if (!check || h != check) {
        cb(jsonResp("{\"error\":\"verify error\"}", 500));
        return;
    }
    cb(jsonOk());
}

void handleArgon2(const HttpRequestPtr& req,
                  std::function<void(const HttpResponsePtr&)>&& cb)
{
    bool ok = false;
    std::string pwd = parsePassword(req, ok);
    if (!ok) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    SemGuard guard(semSlot());
    unsigned char salt[16];
    if (RAND_bytes(salt, sizeof(salt)) != 1) {
        cb(jsonResp("{\"error\":\"hash error\"}", 500));
        return;
    }
    char hash[256];
    int rc = argon2id_hash_encoded(2, 16384, 1, pwd.data(), pwd.size(),
                                   salt, sizeof(salt), 32, hash, sizeof(hash));
    if (rc != ARGON2_OK) {
        cb(jsonResp("{\"error\":\"hash error\"}", 500));
        return;
    }
    rc = argon2id_verify(hash, pwd.data(), pwd.size());
    if (rc != ARGON2_OK) {
        cb(jsonResp("{\"error\":\"verify error\"}", 500));
        return;
    }
    cb(jsonOk());
}
