#include "app.h"

#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/sha.h>
#include <openssl/rand.h>

#include <malloc.h>
#include <arpa/inet.h>
#include <netdb.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>

#include <algorithm>
#include <cstdio>
#include <fstream>
#include <cstring>
#include <iostream>

static drogon::orm::DbClientPtr gDb;
static drogon::nosql::RedisClientPtr gRedis;

drogon::orm::DbClientPtr dbClient() { return gDb; }
drogon::nosql::RedisClientPtr redisClient() { return gRedis; }

std::string envOr(const char* key, const std::string& fallback)
{
    const char* v = std::getenv(key);
    return (v && *v) ? std::string(v) : fallback;
}

void logMsg(const std::string& msg)
{
    std::fprintf(stderr, "%s\n", msg.c_str());
}

HttpResponsePtr jsonResp(const std::string& body, int status)
{
    auto resp = HttpResponse::newHttpResponse();
    resp->setStatusCode(static_cast<HttpStatusCode>(status));
    resp->setContentTypeCode(CT_APPLICATION_JSON);
    resp->setBody(body);
    return resp;
}

HttpResponsePtr jsonOk()
{
    return jsonResp("{\"ok\":true}");
}

HttpResponsePtr rawResp(const std::string& body, const std::string& contentType, int status)
{
    auto resp = HttpResponse::newHttpResponse();
    resp->setStatusCode(static_cast<HttpStatusCode>(status));
    resp->setContentTypeString(contentType);
    resp->setBody(body);
    return resp;
}

HttpResponsePtr rawResp(std::string&& body, const std::string& contentType, int status)
{
    auto resp = HttpResponse::newHttpResponse();
    resp->setStatusCode(static_cast<HttpStatusCode>(status));
    resp->setContentTypeString(contentType);
    resp->setBody(std::move(body));
    return resp;
}

std::string jsonEscape(const std::string& s)
{
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    return out;
}

ThreadPool::ThreadPool(size_t n)
{
    for (size_t i = 0; i < n; ++i) {
        workers_.emplace_back([this] {
            while (true) {
                std::function<void()> task;
                {
                    std::unique_lock<std::mutex> lk(mu_);
                    cv_.wait(lk, [this] { return stop_ || !tasks_.empty(); });
                    if (stop_ && tasks_.empty()) return;
                    task = std::move(tasks_.front());
                    tasks_.pop_front();
                }
                task();
            }
        });
    }
}

ThreadPool::~ThreadPool()
{
    {
        std::unique_lock<std::mutex> lk(mu_);
        stop_ = true;
    }
    cv_.notify_all();
    for (auto& th : workers_) th.join();
}

void ThreadPool::enqueue(std::function<void()> fn)
{
    {
        std::unique_lock<std::mutex> lk(mu_);
        tasks_.push_back(std::move(fn));
    }
    cv_.notify_one();
}

ThreadPool& blockPool()
{
    static ThreadPool pool(16);
    return pool;
}

ThreadPool& pipelinePool()
{
    static ThreadPool pool(20);
    return pool;
}

PgPool::PgPool(int n)
{
    std::string dsn = envOr("DATABASE_URL", "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable");
    for (int i = 0; i < n; ++i) {
        PGconn* conn = nullptr;
        for (int attempt = 0; attempt < 80; ++attempt) {
            conn = PQconnectdb(dsn.c_str());
            if (conn && PQstatus(conn) == CONNECTION_OK) break;
            if (conn) PQfinish(conn);
            conn = nullptr;
            std::this_thread::sleep_for(std::chrono::milliseconds(250));
        }
        if (!conn) {
            logMsg("postgres connect failed");
            std::exit(1);
        }
        PQsetClientEncoding(conn, "UTF8");
        PGresult* prep = PQprepare(conn, "sel_url_by_code",
                                   "SELECT url FROM links WHERE code = $1", 1, nullptr);
        if (!prep || PQresultStatus(prep) != PGRES_COMMAND_OK) {
            if (prep) PQclear(prep);
            logMsg("postgres prepare failed");
            std::exit(1);
        }
        PQclear(prep);
        conns_.push_back(conn);
    }
}

PgPool::~PgPool()
{
    for (auto* c : conns_) PQfinish(c);
}

PGconn* PgPool::acquire()
{
    std::unique_lock<std::mutex> lk(mu_);
    cv_.wait(lk, [this] { return !conns_.empty(); });
    PGconn* c = conns_.back();
    conns_.pop_back();
    return c;
}

void PgPool::release(PGconn* c)
{
    {
        std::unique_lock<std::mutex> lk(mu_);
        conns_.push_back(c);
    }
    cv_.notify_one();
}

AppState::AppState()
{
    slowBase = envOr("SLOW_BASE", "http://bench-slow:9000");
    s3Endpoint = envOr("S3_ENDPOINT", "http://bench-s3:9000");
    s3Bucket = envOr("S3_BUCKET", "bench");
    s3Access = envOr("S3_ACCESS_KEY", "minioadmin");
    s3Secret = envOr("S3_SECRET_KEY", "minioadmin");
    s3Region = envOr("S3_REGION", "us-east-1");

    mkdir("/tmp/upload", 0755);
    uploadFds.reserve(128);
    for (int slot = 0; slot < 64; ++slot) {
        for (int k = 1; k <= 2; ++k) {
            char path[256];
            std::snprintf(path, sizeof(path), "/tmp/upload/%d-file%d.bin", slot, k);
            int fd = open(path, O_CREAT | O_RDWR, 0644);
            if (fd < 0) {
                logMsg(std::string("open upload file failed: ") + path);
                std::exit(1);
            }
            uploadFds.push_back(fd);
        }
    }
    streamBody.resize(64 * 1024 * 16);
    for (size_t off = 0; off < streamBody.size(); ++off) {
        streamBody[off] = static_cast<char>((off % (64 * 1024)) * 31 + 7);
    }
}

AppState& state()
{
    static AppState st;
    return st;
}

static std::string resolveHost(const std::string& host);

static void parseHttpBase(const std::string& url, std::string& host, unsigned short& port)
{
    std::string rest = url;
    auto scheme = rest.find("://");
    if (scheme != std::string::npos) rest = rest.substr(scheme + 3);
    auto slash = rest.find('/');
    if (slash != std::string::npos) rest = rest.substr(0, slash);
    port = 80;
    auto colon = rest.rfind(':');
    if (colon != std::string::npos && rest.find(']') == std::string::npos) {
        host = rest.substr(0, colon);
        port = static_cast<unsigned short>(std::atoi(rest.substr(colon + 1).c_str()));
    } else {
        host = rest;
    }
}

void initSlowClients()
{
    auto& st = state();
    std::string host;
    unsigned short port = 80;
    parseHttpBase(st.slowBase, host, port);
    host = resolveHost(host);
    st.slowClients.reserve(384);
    for (int i = 0; i < 384; ++i) {
        st.slowClients.push_back(HttpClient::newHttpClient(host, port, false));
    }
}

void initS3Clients()
{
    auto& st = state();
    std::string host;
    unsigned short port = 80;
    parseHttpBase(st.s3Endpoint, host, port);
    host = resolveHost(host);
    constexpr int kS3Clients = 64;
    st.s3Clients.reserve(kS3Clients);
    for (int i = 0; i < kS3Clients; ++i) {
        st.s3Clients.push_back(HttpClient::newHttpClient(host, port, false));
    }
}

static std::string resolveHost(const std::string& host)
{
    addrinfo hints{};
    hints.ai_family = AF_INET;
    hints.ai_socktype = SOCK_STREAM;
    addrinfo* res = nullptr;
    if (getaddrinfo(host.c_str(), nullptr, &hints, &res) == 0 && res) {
        char buf[INET_ADDRSTRLEN];
        auto* sa = reinterpret_cast<sockaddr_in*>(res->ai_addr);
        if (inet_ntop(AF_INET, &sa->sin_addr, buf, sizeof(buf))) {
            std::string out(buf);
            freeaddrinfo(res);
            return out;
        }
        freeaddrinfo(res);
    }
    return host;
}

static void parseRedisUrl(const std::string& url, std::string& host, unsigned short& port)
{
    std::string rest = url;
    auto scheme = rest.find("://");
    if (scheme != std::string::npos) rest = rest.substr(scheme + 3);
    auto slash = rest.find('/');
    if (slash != std::string::npos) rest = rest.substr(0, slash);
    auto at = rest.rfind('@');
    if (at != std::string::npos) rest = rest.substr(at + 1);
    auto colon = rest.rfind(':');
    if (colon != std::string::npos) {
        host = rest.substr(0, colon);
        port = static_cast<unsigned short>(std::atoi(rest.substr(colon + 1).c_str()));
    } else {
        host = rest;
        port = 6379;
    }
    if (host.empty()) host = "bench-redis";
}

template <typename Fn>
static auto poolHandler(ThreadPool& (*getPool)(), Fn fn)
{
    return [fn, getPool](const HttpRequestPtr& req,
                         std::function<void(const HttpResponsePtr&)>&& cb) mutable {
        auto cbPtr = std::make_shared<std::function<void(const HttpResponsePtr&)>>(std::move(cb));
        HttpRequestPtr r = req;
        getPool().enqueue([fn, r, cbPtr]() mutable {
            fn(r, std::move(*cbPtr));
        });
    };
}

// health is replied directly on the I/O loop for low cold-start latency

int main()
{
    mallopt(M_ARENA_MAX, 2);
    if (access("/tmp/static.bin", F_OK) != 0) {
        std::ofstream out("/tmp/static.bin", std::ios::binary | std::ios::trunc);
        for (int i = 0; i < 262144; ++i) {
            char b = static_cast<char>((i * 31 + 7) & 0xFF);
            out.write(&b, 1);
        }
    }
    state();  // connect raw pg pool and prepare files before accepting traffic
    startSseServer();  // raw SSE server on :8001 (see compute.cpp)
    startGrpcServer();  // gRPC server-streaming on :8002 (see compute.cpp)
    int port = std::atoi(envOr("PORT", "8000").c_str());

    auto& app = drogon::app();
    app.setThreadNum(2)
        .setLogLevel(trantor::Logger::kWarn)
        .setClientMaxBodySize(4 * 1024 * 1024)
        .addListener("0.0.0.0", port);

    gDb = drogon::orm::DbClient::newPgClient(
        envOr("DATABASE_URL", "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable"),
        20, false);

    std::string redisHost;
    unsigned short redisPort = 6379;
    parseRedisUrl(envOr("REDIS_URL", "redis://bench-redis:6379"), redisHost, redisPort);
    redisHost = resolveHost(redisHost);
    gRedis = drogon::nosql::RedisClient::newRedisClient(
        trantor::InetAddress(redisHost, redisPort), 20);

    initSlowClients();
    initS3Clients();

    app.registerHandler("/health",
        [](const HttpRequestPtr&, std::function<void(const HttpResponsePtr&)>&& cb) {
            cb(jsonResp("{\"ok\":true}"));
        },
        {Get});
    app.registerHandler("/links/{1}", &getLinkCoro, {Get});
    app.registerHandler("/links", &createLinkCoro, {Post});
    app.registerHandler("/top-links", &topLinksCoro, {Get});
    app.registerHandler("/batch-write", &batchWriteCoro, {Post});
    app.registerHandler("/queries", poolHandler(pipelinePool, handleQueries), {Get});
    app.registerHandler("/transfer", poolHandler(pipelinePool, handleTransfer), {Post});
    app.registerHandler("/auth/token", &handleAuthToken, {Get});
    app.registerHandler("/auth", &handleAuthVerify, {Get});
    app.registerHandler("/upload", poolHandler(blockPool, handleUpload), {Post});
    app.registerHandler("/csv-import", poolHandler(blockPool, handleCsvImport), {Post});
    app.registerHandler("/csv-export", &handleCsvExport, {Get});
    app.registerHandler("/media", &createMediaCoro, {Post});
    app.registerHandler("/media/read", &readMediaCoro, {Get});
    app.registerHandler("/stream", &handleStream, {Get});
    app.registerHandler("/static.bin",
        [](const HttpRequestPtr&, std::function<void(const HttpResponsePtr&)>&& cb) {
            auto resp = HttpResponse::newFileResponse("/tmp/static.bin");
            resp->setContentTypeString("application/octet-stream");
            cb(resp);
        },
        {Get});
    app.registerHandler("/parse", &handleParse, {Post});
    app.registerHandler("/large-json", &handleLargeJson, {Get});
    app.registerHandler("/nested", &handleNested, {Get});
    app.registerHandler("/fortunes", &fortunesCoro, {Get});
    app.registerHandler("/pg-types", poolHandler(pipelinePool, handlePgTypes), {Get});
    app.registerHandler("/range", poolHandler(pipelinePool, handleRange), {Get});
    app.registerHandler("/delay", &delayCoro, {Get});
    app.registerHandler("/aggregate", &aggregateCoro, {Get});
    app.registerHandler("/cache/stats", &handleCacheStats, {Get});
    app.registerHandler("/cache/{1}", &cacheLinkCoro, {Get});
    app.registerHandler("/qr", &handleQr, {Get});
    app.registerHandler("/hash", poolHandler(blockPool, handleHash), {Post});
    app.registerHandler("/password", poolHandler(blockPool, handlePassword), {Post});
    app.registerHandler("/argon2", poolHandler(blockPool, handleArgon2), {Post});
    app.registerHandler("/graphql", poolHandler(blockPool, handleGraphQL), {Post});

    app.run();
    return 0;
}
