#include "app.h"

#include <coroutine>
#include <memory>
#include <mutex>
#include <unordered_map>

namespace {

struct Flight {
    std::mutex mu;
    bool done{false};
    int status{200};
    std::string body;
    std::vector<std::function<void()>> waiters;
};

std::mutex gFlightsMu;
std::unordered_map<std::string, std::shared_ptr<Flight>> gFlights;

struct FlightAwait {
    std::shared_ptr<Flight> flight;

    bool await_ready() const noexcept { return false; }

    bool await_suspend(std::coroutine_handle<> handle)
    {
        auto* loop = trantor::EventLoop::getEventLoopOfCurrentThread();
        {
            std::lock_guard<std::mutex> lk(flight->mu);
            if (flight->done) return false;
            flight->waiters.push_back([loop, handle]() {
                if (loop) {
                    loop->queueInLoop([handle]() { handle.resume(); });
                } else {
                    handle.resume();
                }
            });
        }
        return true;
    }

    void await_resume() const noexcept {}
};

}  // namespace

void handleCacheStats(const HttpRequestPtr&,
                      std::function<void(const HttpResponsePtr&)>&& cb)
{
    cb(jsonResp("{\"db_queries\":" +
                std::to_string(state().cacheDbQueries.load()) + "}"));
}

Task<HttpResponsePtr> cacheLinkCoro(HttpRequestPtr req, std::string code)
{
    (void)req;
    std::string key = "cache:link:" + code;
    auto redis = redisClient();

    // First Redis lookup; a miss (or Redis error) falls through to singleflight.
    try {
        auto rr = co_await redis->execCommandCoro("GET %s", key.c_str());
        if (!rr.isNil()) {
            std::string cached = rr.asString();
            co_return jsonResp("{\"code\":\"" + jsonEscape(code) + "\",\"url\":\"" +
                               jsonEscape(cached) + "\"}");
        }
    } catch (...) {
    }

    std::shared_ptr<Flight> flight;
    bool leader = false;
    {
        std::lock_guard<std::mutex> lk(gFlightsMu);
        auto it = gFlights.find(code);
        if (it != gFlights.end()) {
            flight = it->second;
        } else {
            flight = std::make_shared<Flight>();
            gFlights.emplace(code, flight);
            leader = true;
        }
    }

    if (!leader) {
        co_await FlightAwait{flight};
        int status;
        std::string body;
        {
            std::lock_guard<std::mutex> lk(flight->mu);
            status = flight->status;
            body = flight->body;
        }
        co_return jsonResp(body, status);
    }

    int status = 500;
    std::string body = "{\"error\":\"db error\"}";
    std::string url;
    try {
        auto db = dbClient();
        state().cacheDbQueries.fetch_add(1);
        auto r = co_await db->execSqlCoro(
            "SELECT url FROM links WHERE code = $1", code);
        if (r.size() == 0) {
            status = 404;
            body = "{\"error\":\"not found\"}";
        } else {
            const auto& f = r[0][0];
            if (!f.isNull()) url.assign(f.c_str(), f.length());
            try {
                co_await redis->execCommandCoro(
                    "SET %s %s PX %d", key.c_str(), url.c_str(), 100);
            } catch (...) {
            }
            status = 200;
            body = "{\"code\":\"" + jsonEscape(code) + "\",\"url\":\"" +
                   jsonEscape(url) + "\"}";
        }
    } catch (...) {
        status = 500;
        body = "{\"error\":\"db error\"}";
    }

    std::vector<std::function<void()>> waiters;
    {
        std::lock_guard<std::mutex> lk(flight->mu);
        flight->status = status;
        flight->body = body;
        flight->done = true;
        waiters.swap(flight->waiters);
    }
    {
        std::lock_guard<std::mutex> lk(gFlightsMu);
        auto it = gFlights.find(code);
        if (it != gFlights.end() && it->second == flight) gFlights.erase(it);
    }
    for (auto& w : waiters) w();
    co_return jsonResp(body, status);
}
