#include "app.h"

#include <openssl/evp.h>
#include <rapidjson/document.h>
#include <simdjson.h>
#include <trantor/net/EventLoop.h>
#include <trantor/net/InetAddress.h>
#include <trantor/net/TcpConnection.h>
#include <trantor/net/TcpServer.h>

#include <zlib.h>

#include <drogon/WebSocketController.h>

#include <grpcpp/alarm.h>
#include <grpcpp/grpcpp.h>

#include "events.grpc.pb.h"

#include <cctype>
#include <coroutine>
#include <cstdio>
#include <set>
#include <string>
#include <utility>
#include <vector>

namespace {

struct AggJob {
    HttpClientPtr client;
    HttpRequestPtr req;
};

struct AggAwaiter : CallbackAwaiter<std::pair<bool, long long>> {
    std::vector<AggJob> jobs;
    int remaining;
    bool ok{true};
    long long sum{0};

    explicit AggAwaiter(std::vector<AggJob> j)
        : jobs(std::move(j)), remaining(static_cast<int>(jobs.size()))
    {
    }

    bool await_ready() noexcept { return false; }

    void await_suspend(std::coroutine_handle<> handle)
    {
        for (auto& job : jobs) {
            auto client = job.client;
            auto req = job.req;
            client->sendRequest(
                req,
                [this, handle](ReqResult res, const HttpResponsePtr& resp) {
                    if (res != ReqResult::Ok || !resp ||
                        resp->getStatusCode() != k200OK) {
                        ok = false;
                    } else {
                        const auto& body = resp->body();
                        rapidjson::Document doc;
                        doc.Parse(body.data(), body.size());
                        if (doc.HasParseError() || !doc.IsObject() ||
                            !doc.HasMember("value")) {
                            ok = false;
                        } else {
                            const auto& v = doc["value"];
                            if (v.IsInt64()) {
                                sum += v.GetInt64();
                            } else if (v.IsInt()) {
                                sum += v.GetInt();
                            } else if (v.IsUint64()) {
                                sum += static_cast<long long>(v.GetUint64());
                            } else if (v.IsNumber()) {
                                sum += static_cast<long long>(v.GetDouble());
                            } else {
                                ok = false;
                            }
                        }
                    }
                    if (--remaining == 0) {
                        setValue(std::make_pair(ok, sum));
                        handle.resume();
                    }
                },
                5.0);
        }
    }
};

}  // namespace

// SSE on a dedicated raw TCP server (port 8001): Drogon 1.9 has no
// connection-hijack API and its pull-based stream producer spins the IO
// loops, so /events is served by a small trantor TcpServer in its own
// thread: minimal HTTP parse, one event every 250 ms per connection.
namespace {
struct SseCtx
{
    std::string buf;
    trantor::TimerId timer{0};
    bool started{false};
    long long tick{0};
};

void sseSendEvent(const trantor::TcpConnectionPtr& conn, SseCtx& ctx)
{
    std::string payload =
        "data: {\"tick\":" + std::to_string(ctx.tick++) + "}\n\n";
    char hex[16];
    int n = std::snprintf(hex, sizeof(hex), "%zx\r\n", payload.size());
    conn->send(std::string(hex, static_cast<size_t>(n)) + payload + "\r\n");
}
}  // namespace

void startSseServer()
{
    std::thread([]() {
        trantor::EventLoop loop;
        trantor::InetAddress addr(8001);
        trantor::TcpServer server(&loop, addr, "sse");
        server.setConnectionCallback(
            [](const trantor::TcpConnectionPtr& conn) {
                if (conn->connected()) {
                    conn->setContext(std::shared_ptr<void>(std::make_shared<SseCtx>()));
                } else if (conn->hasContext()) {
                    auto ctx = conn->getContext<SseCtx>();
                    conn->getLoop()->invalidateTimer(ctx->timer);
                }
            });
        server.setRecvMessageCallback(
            [](const trantor::TcpConnectionPtr& conn, trantor::MsgBuffer* buf) {
                auto ctx = conn->getContext<SseCtx>();
                if (!ctx) return;
                if (ctx->started) return;
                ctx->buf += std::string(buf->peek(), buf->readableBytes());
                buf->retrieveAll();
                if (ctx->buf.find("\r\n\r\n") == std::string::npos) return;
                if (ctx->buf.rfind("GET /events", 0) != 0) {
                    conn->send(
                        "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                    conn->shutdown();
                    return;
                }
                ctx->started = true;
                conn->send(
                    "HTTP/1.1 200 OK\r\n"
                    "Content-Type: text/event-stream\r\n"
                    "Cache-Control: no-cache\r\n"
                    "Connection: keep-alive\r\n"
                    "Transfer-Encoding: chunked\r\n\r\n");
                sseSendEvent(conn, *ctx);
                ctx->timer = conn->getLoop()->runEvery(0.25, [conn, ctx]() {
                    sseSendEvent(conn, *ctx);
                });
            });
        server.start();
        loop.loop();
    }).detach();
}

// gRPC server-streaming on :8002 (8001 is taken by the SSE raw server above).
// Tick 0 immediately, then one every 250 ms until the client cancels.
// Callback reactor, deliberately: a sync handler blocks a poller thread for
// the stream's whole life, which caps concurrent streams far below 500
// (measured ~1900 events at c500 vs ~5500 for the async reactor).
namespace {
class TickReactor final : public ::grpc::ServerWriteReactor<bench::events::TickEvent>
{
  public:
    explicit TickReactor(::grpc::CallbackServerContext* ctx) : ctx_(ctx)
    {
        ev_.set_tick(tick_++);
        StartWrite(&ev_);
    }

    void OnWriteDone(bool ok) override
    {
        if (!ok || ctx_->IsCancelled()) {
            Finish(::grpc::Status::OK);
            return;
        }
        alarm_.Set(std::chrono::system_clock::now() + std::chrono::milliseconds(250),
                   [this](bool alarmOk) {
                       if (!alarmOk || ctx_->IsCancelled()) {
                           Finish(::grpc::Status::OK);
                           return;
                       }
                       ev_.set_tick(tick_++);
                       StartWrite(&ev_);
                   });
    }

    void OnDone() override { delete this; }

  private:
    ::grpc::CallbackServerContext* ctx_;
    bench::events::TickEvent ev_;
    ::grpc::Alarm alarm_;
    int64_t tick_{0};
};

class UnaryReactor final : public ::grpc::ServerUnaryReactor
{
  public:
    void OnDone() override { delete this; }
};

class UploadReactor final
    : public ::grpc::ServerReadReactor<bench::events::Chunk>
{
  public:
    explicit UploadReactor(bench::events::UploadSummary* response)
        : response_(response)
    {
        StartRead(&chunk_);
    }

    void OnReadDone(bool ok) override
    {
        if (ok) {
            ++count_;
            sum_ += chunk_.n();
            StartRead(&chunk_);
        } else {
            response_->set_count(count_);
            response_->set_sum(sum_);
            Finish(::grpc::Status::OK);
        }
    }

    void OnDone() override { delete this; }

  private:
    bench::events::UploadSummary* response_;
    bench::events::Chunk chunk_;
    int64_t count_{0};
    int64_t sum_{0};
};

class EventStreamCallbackService final
    : public bench::events::EventStream::CallbackService
{
  public:
    ::grpc::ServerWriteReactor<bench::events::TickEvent>* Subscribe(
        ::grpc::CallbackServerContext* ctx,
        const bench::events::SubscribeRequest*) override
    {
        return new TickReactor(ctx);
    }

    ::grpc::ServerUnaryReactor* Unary(
        ::grpc::CallbackServerContext* ctx,
        const bench::events::UnaryRequest* request,
        bench::events::UnaryResponse* response) override
    {
        (void)ctx;
        response->set_id(request->id());
        response->set_result(request->id() * 31 + request->n());
        auto* reactor = new UnaryReactor();
        reactor->Finish(::grpc::Status::OK);
        return reactor;
    }

    ::grpc::ServerReadReactor<bench::events::Chunk>* Upload(
        ::grpc::CallbackServerContext*,
        bench::events::UploadSummary* response) override
    {
        return new UploadReactor(response);
    }
};
}  // namespace

void startGrpcServer()
{
    std::thread([]() {
        EventStreamCallbackService service;
        ::grpc::ServerBuilder builder;
        builder.AddListeningPort("0.0.0.0:8002", ::grpc::InsecureServerCredentials());
        builder.RegisterService(&service);
        auto server = builder.BuildAndStart();
        if (!server) {
            std::fprintf(stderr, "grpc server failed to start\n");
            return;
        }
        server->Wait();
    }).detach();
}

// WebSocket /ws on the main HTTP port: Drogon has a native WS controller.
// Ticks are driven by a timer on the app loop (WebSocketConnection exposes
// no per-connection loop); send() queues onto the connection's IO loop.
namespace {
struct WsCtx
{
    trantor::TimerId timer{0};
    long long tick{0};
};

class WsController : public drogon::WebSocketController<WsController>
{
  public:
    void handleNewConnection(const HttpRequestPtr&,
                             const drogon::WebSocketConnectionPtr& conn) override
    {
        auto ctx = std::make_shared<WsCtx>();
        conn->setContext(ctx);
        sendTick(conn, *ctx);
        auto* loop = drogon::app().getLoop();
        ctx->timer = loop->runEvery(0.25, [conn, ctx]() {
            if (conn->connected()) sendTick(conn, *ctx);
        });
    }

    void handleNewMessage(const drogon::WebSocketConnectionPtr&,
                          std::string&&,
                          const drogon::WebSocketMessageType&) override
    {
        // clients send nothing in this scenario (pongs are automatic)
    }

    void handleConnectionClosed(const drogon::WebSocketConnectionPtr& conn) override
    {
        if (auto ctx = conn->getContext<WsCtx>()) {
            auto* loop = drogon::app().getLoop();
            auto timer = ctx->timer;
            loop->queueInLoop([loop, timer]() { loop->invalidateTimer(timer); });
        }
    }

    WS_PATH_LIST_BEGIN
    WS_PATH_ADD("/ws");
    WS_PATH_LIST_END

  private:
    static void sendTick(const drogon::WebSocketConnectionPtr& conn, WsCtx& ctx)
    {
        conn->send("{\"tick\":" + std::to_string(ctx.tick++) + "}");
    }
};

std::mutex bcastMutex;
std::set<drogon::WebSocketConnectionPtr> bcastConns;

class WsBroadcastController
    : public drogon::WebSocketController<WsBroadcastController>
{
  public:
    void handleNewConnection(const HttpRequestPtr&,
                             const drogon::WebSocketConnectionPtr& conn) override
    {
        std::lock_guard<std::mutex> lock(bcastMutex);
        bcastConns.insert(conn);
    }

    void handleNewMessage(const drogon::WebSocketConnectionPtr&,
                          std::string&& message,
                          const drogon::WebSocketMessageType& type) override
    {
        if (type != drogon::WebSocketMessageType::Text) return;
        std::set<drogon::WebSocketConnectionPtr> targets;
        {
            std::lock_guard<std::mutex> lock(bcastMutex);
            targets = bcastConns;
        }
        for (auto& conn : targets) {
            if (conn->connected()) conn->send(message);
        }
    }

    void handleConnectionClosed(const drogon::WebSocketConnectionPtr& conn) override
    {
        std::lock_guard<std::mutex> lock(bcastMutex);
        bcastConns.erase(conn);
    }

    WS_PATH_LIST_BEGIN
    WS_PATH_ADD("/ws-broadcast");
    WS_PATH_LIST_END
};
}  // namespace

void handleHash(const HttpRequestPtr& req,
                std::function<void(const HttpResponsePtr&)>&& cb)
{
    const auto& body = req->body();
    unsigned char digest[EVP_MAX_MD_SIZE];
    unsigned int dlen = 0;
    EVP_Digest(body.data(), body.size(), digest, &dlen, EVP_sha256(), nullptr);
    static const char* hexd = "0123456789abcdef";
    std::string hex;
    hex.reserve(dlen * 2);
    for (unsigned int i = 0; i < dlen; i++) {
        hex += hexd[digest[i] >> 4];
        hex += hexd[digest[i] & 0xf];
    }
    cb(jsonResp("{\"sha256\":\"" + hex + "\",\"bytes\":" +
                    std::to_string(body.size()) + "}",
                200));
}

void handleParse(const HttpRequestPtr& req,
                 std::function<void(const HttpResponsePtr&)>&& cb)
{
    const auto& body = req->body();
    // simdjson ondemand: streaming parse, no DOM tree. thread_local parser
    // reuses its stage buffers across requests served by this IO thread.
    thread_local simdjson::ondemand::parser parser;
    simdjson::padded_string padded(body.data(), body.size());
    simdjson::ondemand::document doc;
    if (parser.iterate(padded).get(doc)) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    simdjson::ondemand::array arr;
    if (doc.get_array().get(arr)) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    long long sum = 0;
    size_t count = 0;
    for (auto el : arr) {
        simdjson::ondemand::object obj;
        if (el.get_object().get(obj)) {
            cb(jsonResp("{\"error\":\"bad request\"}", 400));
            return;
        }
        auto field = obj["value"];
        int64_t v = 0;
        if (!field.get_int64().get(v)) {
            sum += v;
        } else {
            double d = 0;
            if (field.get_double().get(d)) {
                cb(jsonResp("{\"error\":\"bad request\"}", 400));
                return;
            }
            sum += static_cast<long long>(d);
        }
        ++count;
    }
    cb(jsonResp("{\"count\":" + std::to_string(count) + ",\"sum\":" +
                std::to_string(sum) + "}"));
}

static void buildNested(std::string& out, int depth, int acc)
{
    out += "{\"v\":";
    out += std::to_string(depth * 1000 + acc);
    if (depth < 6) {
        out += ",\"c\":[";
        for (int i = 0; i < 4; ++i) {
            if (i) out.push_back(',');
            buildNested(out, depth + 1, acc * 4 + i);
        }
        out += ']';
    }
    out.push_back('}');
}

void handleNested(const HttpRequestPtr&,
                  std::function<void(const HttpResponsePtr&)>&& cb)
{
    std::string out;
    out.reserve(80000);
    buildNested(out, 0, 0);
    cb(jsonResp(out));
}

void handleLargeJson(const HttpRequestPtr& req,
                     std::function<void(const HttpResponsePtr&)>&& cb)
{
    std::string out;
    out.reserve(220000);
    out.push_back('[');
    char buf[256];
    for (int i = 0; i < 2000; ++i) {
        if (i) out.push_back(',');
        int n = std::snprintf(buf, sizeof(buf),
            "{\"id\":%d,\"name\":\"user-%d\",\"email\":\"user-%d@example.com\","
            "\"active\":%s,\"score\":%d}",
            i, i, i, (i % 2 == 0) ? "true" : "false", (i * 37) % 1000);
        out.append(buf, static_cast<size_t>(n));
    }
    out.push_back(']');

    std::string ae = req->getHeader("Accept-Encoding");
    bool wantsGzip = false;
    for (size_t i = 0; i + 4 <= ae.size() && !wantsGzip; ++i) {
        wantsGzip = (std::tolower(static_cast<unsigned char>(ae[i])) == 'g' &&
                     std::tolower(static_cast<unsigned char>(ae[i + 1])) == 'z' &&
                     std::tolower(static_cast<unsigned char>(ae[i + 2])) == 'i' &&
                     std::tolower(static_cast<unsigned char>(ae[i + 3])) == 'p');
    }
    if (!wantsGzip) {
        cb(jsonResp(out));
        return;
    }
    z_stream strm{};
    if (deflateInit2(&strm, 6, Z_DEFLATED, 31, 8, Z_DEFAULT_STRATEGY) != Z_OK) {
        cb(jsonResp(out));
        return;
    }
    std::string compressed(deflateBound(&strm, static_cast<uLong>(out.size())), '\0');
    strm.next_in = reinterpret_cast<Bytef*>(out.data());
    strm.avail_in = static_cast<uInt>(out.size());
    strm.next_out = reinterpret_cast<Bytef*>(compressed.data());
    strm.avail_out = static_cast<uInt>(compressed.size());
    int ret = deflate(&strm, Z_FINISH);
    uLong total = strm.total_out;
    deflateEnd(&strm);
    if (ret != Z_STREAM_END) {
        cb(jsonResp(out));
        return;
    }
    compressed.resize(static_cast<size_t>(total));
    auto resp = jsonResp(std::move(compressed));
    resp->addHeader("Content-Encoding", "gzip");
    cb(resp);
}

Task<HttpResponsePtr> delayCoro(HttpRequestPtr req)
{
    int ms = 10;
    std::string q = req->getParameter("ms");
    if (!q.empty()) {
        try {
            ms = std::stoi(q);
        } catch (...) {
        }
    }
    if (ms < 0) ms = 0;
    if (ms > 1000) ms = 1000;
    if (ms > 0) {
        co_await sleepCoro(drogon::app().getLoop(), ms / 1000.0);
    }
    co_return jsonResp("{\"ms\":" + std::to_string(ms) + "}");
}

Task<HttpResponsePtr> aggregateCoro(HttpRequestPtr req)
{
    (void)req;
    static const char* names[3] = {"a", "b", "c"};
    auto& st = state();
    if (st.slowClients.empty()) {
        co_return jsonResp("{\"error\":\"upstream error\"}", 502);
    }
    size_t base = st.slowNext.fetch_add(3, std::memory_order_relaxed);
    std::vector<AggJob> jobs;
    jobs.reserve(3);
    for (int i = 0; i < 3; ++i) {
        auto r = HttpRequest::newHttpRequest();
        r->setMethod(Get);
        r->setPath(std::string("/") + names[i]);
        jobs.push_back({st.slowClients[(base + i) % st.slowClients.size()], r});
    }
    auto res = co_await AggAwaiter(std::move(jobs));
    if (!res.first) {
        co_return jsonResp("{\"error\":\"upstream error\"}", 502);
    }
    co_return jsonResp("{\"ok\":true,\"sum\":" + std::to_string(res.second) + "}");
}
