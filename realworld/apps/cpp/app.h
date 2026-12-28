#pragma once

#include <drogon/drogon.h>
#include <drogon/utils/coroutine.h>
#include <libpq-fe.h>

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

using namespace drogon;

std::string envOr(const char* key, const std::string& fallback);
void logMsg(const std::string& msg);

// JSON/HTTP helpers
HttpResponsePtr jsonResp(const std::string& body, int status = 200);
HttpResponsePtr jsonOk();
HttpResponsePtr rawResp(const std::string& body, const std::string& contentType,
                        int status = 200);
HttpResponsePtr rawResp(std::string&& body, const std::string& contentType,
                        int status = 200);
std::string jsonEscape(const std::string& s);

class ThreadPool {
  public:
    explicit ThreadPool(size_t n);
    ~ThreadPool();
    void enqueue(std::function<void()> fn);

  private:
    std::vector<std::thread> workers_;
    std::deque<std::function<void()>> tasks_;
    std::mutex mu_;
    std::condition_variable cv_;
    bool stop_{false};
};

// Blocking pools: small pool for libargon2/bcrypt/upload, and a dedicated
// pool for libpq pipeline/transaction queries.
ThreadPool& blockPool();
ThreadPool& pipelinePool();

struct PgPool {
    std::vector<PGconn*> conns_;
    std::mutex mu_;
    std::condition_variable cv_;
    explicit PgPool(int n);
    ~PgPool();
    PGconn* acquire();
    void release(PGconn* c);
};

struct PgConn {
    PgPool& pool;
    PGconn* conn;
    PgConn(PgPool& p) : pool(p), conn(p.acquire()) {}
    ~PgConn() { pool.release(conn); }
    PgConn(const PgConn&) = delete;
    PgConn& operator=(const PgConn&) = delete;
};

struct AppState {
    PgPool pg{20};
    std::atomic<uint64_t> cacheDbQueries{0};
    std::atomic<uint64_t> linkCounter{0};
    std::atomic<uint64_t> mediaCounter{0};
    std::atomic<uint64_t> uploadCounter{0};
    std::string slowBase;
    std::string s3Endpoint;
    std::string s3Bucket;
    std::string s3Access;
    std::string s3Secret;
    std::string s3Region;
    std::vector<HttpClientPtr> slowClients;
    std::atomic<size_t> slowNext{0};
    std::vector<HttpClientPtr> s3Clients;
    std::atomic<size_t> s3Next{0};
    std::vector<int> uploadFds;
    std::string streamBody;
    AppState();
};

AppState& state();
void initSlowClients();
void initS3Clients();

// Async database/Redis clients (Drogon ORM/nosql, non-blocking, shared)
drogon::orm::DbClientPtr dbClient();
drogon::nosql::RedisClientPtr redisClient();

// Async coroutine handlers (Drogon fast PG/Redis/HttpClient clients)
Task<HttpResponsePtr> getLinkCoro(HttpRequestPtr req, std::string code);
Task<HttpResponsePtr> createLinkCoro(HttpRequestPtr req);
Task<HttpResponsePtr> topLinksCoro(HttpRequestPtr req);
Task<HttpResponsePtr> fortunesCoro(HttpRequestPtr req);
Task<HttpResponsePtr> batchWriteCoro(HttpRequestPtr req);
Task<HttpResponsePtr> cacheLinkCoro(HttpRequestPtr req, std::string code);
Task<HttpResponsePtr> aggregateCoro(HttpRequestPtr req);
Task<HttpResponsePtr> createMediaCoro(HttpRequestPtr req);
Task<HttpResponsePtr> readMediaCoro(HttpRequestPtr req);
Task<HttpResponsePtr> delayCoro(HttpRequestPtr req);

// Blocking handlers (dispatched to a small worker pool)
void handleQueries(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleTransfer(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handlePgTypes(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleRange(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleUpload(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleCsvImport(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleCsvExport(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handlePassword(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleArgon2(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);

// Inline CPU handlers (run directly on the IO loop)
void handleAuthToken(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleAuthVerify(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleStream(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleParse(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleHash(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void startSseServer();
void startGrpcServer();
void handleLargeJson(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleNested(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleCacheStats(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleQr(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);
void handleGraphQL(const HttpRequestPtr& req, std::function<void(const HttpResponsePtr&)>&& cb);

