#include "app.h"

#include <nlohmann/json.hpp>

#include <sys/select.h>

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

using json = nlohmann::json;
using drogon::orm::Field;
using drogon::orm::Result;

namespace {

std::string fieldStr(const Field& f)
{
    if (f.isNull()) return {};
    return std::string(f.c_str(), f.length());
}

void appendField(std::string& out, const Field& f)
{
    if (f.isNull()) return;
    out.append(f.c_str(), f.length());
}

PGresult* query1(PGconn* c, const char* sql, const std::string& p1)
{
    const char* vals[1] = {p1.c_str()};
    return PQexecParams(c, sql, 1, nullptr, vals, nullptr, nullptr, 0);
}

std::string colStr(PGresult* r, int row, int col)
{
    if (PQgetisnull(r, row, col)) return {};
    return std::string(PQgetvalue(r, row, col), static_cast<size_t>(PQgetlength(r, row, col)));
}

// Strip whitespace outside JSON strings, preserving key order and contents.
std::string compactJson(const std::string& s)
{
    std::string out;
    out.reserve(s.size());
    bool inStr = false;
    for (size_t i = 0; i < s.size(); ++i) {
        char c = s[i];
        if (inStr) {
            out.push_back(c);
            if (c == '\\' && i + 1 < s.size()) out.push_back(s[++i]);
            else if (c == '"') inStr = false;
        } else if (c == '"') {
            inStr = true;
            out.push_back(c);
        } else if (c != ' ' && c != '\t' && c != '\n' && c != '\r') {
            out.push_back(c);
        }
    }
    return out;
}

// Parse a PG text array {a,"b,c","d\"e"} into unquoted, unescaped elements.
std::vector<std::string> parsePgArray(const std::string& s)
{
    std::vector<std::string> out;
    if (s.size() < 2 || s.front() != '{') return out;
    size_t i = 1;
    while (i < s.size() && s[i] != '}') {
        std::string elem;
        if (s[i] == '"') {
            ++i;
            while (i < s.size() && s[i] != '"') {
                if (s[i] == '\\' && i + 1 < s.size()) {
                    elem.push_back(s[i + 1]);
                    i += 2;
                } else {
                    elem.push_back(s[i++]);
                }
            }
            if (i < s.size()) ++i;  // closing quote
        } else {
            while (i < s.size() && s[i] != ',' && s[i] != '}') elem.push_back(s[i++]);
        }
        out.push_back(std::move(elem));
        if (i < s.size() && s[i] == ',') ++i;
    }
    return out;
}

}  // namespace

void handlePgTypes(const HttpRequestPtr& req,
                   std::function<void(const HttpResponsePtr&)>&& cb)
{
    (void)req;
    static const char* kSql =
        "SELECT i::smallint, i::integer, (1234567890123)::bigint + i, "
        "(12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true, "
        "'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8), "
        "'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid, "
        "date '2024-02-29', timestamp '2024-02-29 12:34:56.789', "
        "timestamptz '2024-02-29 12:34:56.789+00', "
        "'{\"k\":1,\"arr\":[1,2],\"s\":\"é\"}'::jsonb, "
        "ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d\"e']::text[], "
        "'\\xdeadbeef'::bytea FROM generate_series(1, $1) AS i";
    PgConn pc(state().pg);
    const char* vals[1] = {"50"};
    PGresult* r = PQexecParams(pc.conn, kSql, 1, nullptr, vals, nullptr, nullptr, 0);
    if (!r || PQresultStatus(r) != PGRES_TUPLES_OK) {
        if (r) PQclear(r);
        cb(jsonResp("{\"error\":\"db error\"}", 500));
        return;
    }
    int n = PQntuples(r);
    std::string body;
    body.reserve(17207 + 64);
    body.push_back('[');
    for (int row = 0; row < n; ++row) {
        if (row) body.push_back(',');
        std::string ts = colStr(r, row, 12);
        if (!ts.empty() && ts[10] == ' ') ts[10] = 'T';
        std::string tstz = colStr(r, row, 13);
        if (!tstz.empty() && tstz[10] == ' ') tstz[10] = 'T';
        size_t plus = tstz.rfind('+');
        if (plus != std::string::npos) tstz = tstz.substr(0, plus) + 'Z';
        std::vector<std::string> ia = parsePgArray(colStr(r, row, 15));
        std::vector<std::string> ta = parsePgArray(colStr(r, row, 16));
        body += "{\"i2\":";
        body += colStr(r, row, 0);
        body += ",\"i4\":";
        body += colStr(r, row, 1);
        body += ",\"i8\":";
        body += colStr(r, row, 2);
        body += ",\"num\":";
        body += colStr(r, row, 3);
        body += ",\"f4\":";
        body += colStr(r, row, 4);
        body += ",\"f8\":";
        body += colStr(r, row, 5);
        body += ",\"b\":";
        body += (colStr(r, row, 6) == "t" ? "true" : "false");
        body += ",\"txt\":\"";
        body += jsonEscape(colStr(r, row, 7));
        body += "\",\"vc\":\"";
        body += jsonEscape(colStr(r, row, 8));
        body += "\",\"bp\":\"";
        body += jsonEscape(colStr(r, row, 9));
        body += "\",\"uu\":\"";
        body += jsonEscape(colStr(r, row, 10));
        body += "\",\"d\":\"";
        body += jsonEscape(colStr(r, row, 11));
        body += "\",\"ts\":\"";
        body += jsonEscape(ts);
        body += "\",\"tstz\":\"";
        body += jsonEscape(tstz);
        body += "\",\"js\":";
        body += compactJson(colStr(r, row, 14));
        body += ",\"ia\":[";
        for (size_t k = 0; k < ia.size(); ++k) {
            if (k) body.push_back(',');
            body += ia[k];
        }
        body += "],\"ta\":[";
        for (size_t k = 0; k < ta.size(); ++k) {
            if (k) body.push_back(',');
            body.push_back('"');
            body += jsonEscape(ta[k]);
            body.push_back('"');
        }
        body += "],\"by\":\"";
        body += jsonEscape(colStr(r, row, 17));
        body += "\"}";
    }
    body.push_back(']');
    body.push_back('\n');  // match Go writeJSON trailing newline
    PQclear(r);
    cb(jsonResp(body));
}

void handleRange(const HttpRequestPtr& req,
                 std::function<void(const HttpResponsePtr&)>&& cb)
{
    auto parseParam = [&req](const char* name, long long def) {
        std::string q = req->getParameter(name);
        if (q.empty()) return def;
        try {
            size_t pos = 0;
            long long v = std::stoll(q, &pos);
            return pos == q.size() ? v : def;
        } catch (...) {
            return def;
        }
    };
    long long start = parseParam("start", 1);
    if (start < 1) start = 1;
    long long len = parseParam("len", 20);
    if (len < 1) len = 1;
    if (len > 100) len = 100;

    static const char* kSql =
        "SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2";
    PgConn pc(state().pg);
    std::string startStr = std::to_string(start);
    std::string lenStr = std::to_string(len);
    const char* vals[2] = {startStr.c_str(), lenStr.c_str()};
    PGresult* r = PQexecParams(pc.conn, kSql, 2, nullptr, vals, nullptr, nullptr, 0);
    if (!r || PQresultStatus(r) != PGRES_TUPLES_OK) {
        if (r) PQclear(r);
        cb(jsonResp("{\"error\":\"db error\"}", 500));
        return;
    }
    int n = PQntuples(r);
    std::string body;
    body.reserve(64 + static_cast<size_t>(n) * 96);
    body.push_back('[');
    for (int row = 0; row < n; ++row) {
        if (row) body.push_back(',');
        body += "{\"id\":";
        body += colStr(r, row, 0);
        body += ",\"code\":\"";
        body += jsonEscape(colStr(r, row, 1));
        body += "\",\"url\":\"";
        body += jsonEscape(colStr(r, row, 2));
        body += "\"}";
    }
    body.push_back(']');
    body.push_back('\n');  // match Go writeJSON trailing newline
    PQclear(r);
    cb(jsonResp(body));
}

Task<HttpResponsePtr> getLinkCoro(HttpRequestPtr req, std::string code)
{
    (void)req;
    try {
        auto db = dbClient();
        auto r = co_await db->execSqlCoro(
            "SELECT code, url FROM links WHERE code = $1", code);
        if (r.size() == 0) {
            co_return jsonResp("{\"error\":\"not found\"}", 404);
        }
        std::string gotCode = fieldStr(r[0][0]);
        std::string url = fieldStr(r[0][1]);
        co_return jsonResp("{\"code\":\"" + jsonEscape(gotCode) + "\",\"url\":\"" +
                           jsonEscape(url) + "\"}");
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
}

Task<HttpResponsePtr> createLinkCoro(HttpRequestPtr req)
{
    json in;
    try {
        in = json::parse(req->body());
    } catch (...) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    if (!in.is_object() || !in.contains("url") || !in["url"].is_string() ||
        in["url"].get<std::string>().empty()) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    std::string url = in["url"].get<std::string>();
    uint64_t n = state().linkCounter.fetch_add(1) + 1;
    std::string code = "gen-" + std::to_string(n);
    try {
        auto db = dbClient();
        co_await db->execSqlCoro("INSERT INTO links(code, url) VALUES ($1, $2)",
                                 code, url);
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
    co_return jsonOk();
}

Task<HttpResponsePtr> topLinksCoro(HttpRequestPtr req)
{
    (void)req;
    try {
        auto db = dbClient();
        auto r = co_await db->execSqlCoro(
            "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l "
            "JOIN link_stats s ON s.link_id = l.id "
            "ORDER BY s.clicks DESC, l.id ASC LIMIT 100");
        std::string body;
        body.reserve(128 + r.size() * 120);
        body.push_back('[');
        for (size_t i = 0; i < r.size(); ++i) {
            if (i) body.push_back(',');
            auto row = r[i];
            body += "{\"id\":";
            appendField(body, row[0]);
            body += ",\"code\":\"";
            body += jsonEscape(fieldStr(row[1]));
            body += "\",\"url\":\"";
            body += jsonEscape(fieldStr(row[2]));
            body += "\",\"clicks\":";
            appendField(body, row[3]);
            body += ",\"updated_at\":";
            appendField(body, row[4]);
            body.push_back('}');
        }
        body.push_back(']');
        co_return jsonResp(body);
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
}

Task<HttpResponsePtr> fortunesCoro(HttpRequestPtr req)
{
    (void)req;
    try {
        auto db = dbClient();
        auto r = co_await db->execSqlCoro("SELECT id, message FROM fortunes");
        std::vector<std::pair<std::string, std::string>> rows;
        rows.reserve(r.size() + 1);
        for (size_t i = 0; i < r.size(); ++i) {
            rows.emplace_back(fieldStr(r[i][0]), fieldStr(r[i][1]));
        }
        rows.emplace_back("0", "Additional fortune added at request time.");
        std::sort(rows.begin(), rows.end(),
                  [](const auto& a, const auto& b) { return a.second < b.second; });
        std::string body;
        body.reserve(1024);
        body += "<!DOCTYPE html><html><head><title>Fortunes</title></head><body>"
                "<table><tr><th>id</th><th>message</th></tr>";
        for (const auto& [id, message] : rows) {
            body += "<tr><td>";
            body += id;
            body += "</td><td>";
            for (char c : message) {
                switch (c) {
                    case '&': body += "&amp;"; break;
                    case '<': body += "&lt;"; break;
                    case '>': body += "&gt;"; break;
                    case '"': body += "&quot;"; break;
                    default: body.push_back(c); break;
                }
            }
            body += "</td></tr>";
        }
        body += "</table></body></html>";
        co_return rawResp(std::move(body), "text/html; charset=utf-8");
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
}

Task<HttpResponsePtr> batchWriteCoro(HttpRequestPtr req)
{
    json in;
    try {
        in = json::parse(req->body());
    } catch (...) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    if (!in.is_object() || !in.contains("count") || !in["count"].is_number_integer()) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    int count = in["count"].get<int>();
    if (count < 1 || count > 100) {
        co_return jsonResp("{\"error\":\"bad request\"}", 400);
    }
    std::string sql = "INSERT INTO batch_items(n, payload) VALUES ";
    std::string x32(32, 'x');
    sql.reserve(sql.size() + count * 16);
    for (int i = 0; i < count; ++i) {
        if (i) sql.push_back(',');
        sql += "($" + std::to_string(2 * i + 1) + ",$" + std::to_string(2 * i + 2) + ")";
    }
    try {
        auto db = dbClient();
        auto binder = *db << sql;
        for (int i = 0; i < count; ++i) {
            std::string payload = "batch-" + std::to_string(i) + "-" + x32;
            binder << i;
            binder << payload;
        }
        co_await orm::internal::SqlAwaiter(std::move(binder));
    } catch (...) {
        co_return jsonResp("{\"error\":\"db error\"}", 500);
    }
    co_return jsonResp("{\"ok\":true,\"rows\":" + std::to_string(count) + "}");
}

void handleQueries(const HttpRequestPtr& req,
                   std::function<void(const HttpResponsePtr&)>&& cb)
{
    int count = 20;
    std::string q = req->getParameter("count");
    if (!q.empty()) {
        try {
            count = std::stoi(q);
        } catch (...) {
        }
    }
    if (count < 1) count = 1;
    if (count > 100) count = 100;

    PgConn pc(state().pg);
    PGconn* c = pc.conn;
    if (!PQenterPipelineMode(c)) {
        cb(jsonResp("{\"error\":\"db error\"}", 500));
        return;
    }

    bool ok = true;
    int sent = 0;
    for (int i = 1; i <= count; ++i) {
        char code[32];
        std::snprintf(code, sizeof(code), "code-%04d", i);
        const char* vals[1] = {code};
        if (!PQsendQueryPrepared(c, "sel_url_by_code",
                                 1, vals, nullptr, nullptr, 0)) {
            ok = false;
            break;
        }
        ++sent;
    }
    if (PQpipelineSync(c) == 0) ok = false;

    int flushed = PQflush(c);
    while (flushed == 1) {
        int fd = PQsocket(c);
        fd_set wfds;
        FD_ZERO(&wfds);
        FD_SET(fd, &wfds);
        struct timeval tv{0, 1000};
        if (select(fd + 1, nullptr, &wfds, nullptr, &tv) <= 0) {
            ok = false;
            break;
        }
        flushed = PQflush(c);
    }
    if (flushed < 0) ok = false;

    long long sum = 0;
    int got = 0;
    // In pipeline mode each command's results are terminated by PQgetResult
    // returning null; the trailing PGRES_PIPELINE_SYNC result follows them.
    for (int i = 0; i < sent; ++i) {
        bool gotResult = false;
        while (true) {
            PGresult* r = PQgetResult(c);
            if (!r) break;
            if (gotResult) ok = false;
            if (ok && PQresultStatus(r) == PGRES_TUPLES_OK && PQntuples(r) == 1) {
                sum += static_cast<long long>(strlen(PQgetvalue(r, 0, 0)));
            } else {
                ok = false;
            }
            gotResult = true;
            PQclear(r);
        }
        if (!gotResult) ok = false;
        ++got;
    }
    while (true) {
        PGresult* r = PQgetResult(c);
        if (!r) break;
        if (PQresultStatus(r) != PGRES_PIPELINE_SYNC) ok = false;
        PQclear(r);
    }
    PQexitPipelineMode(c);
    if (!ok || sent != count || got != count) {
        cb(jsonResp("{\"error\":\"db error\"}", 500));
        return;
    }
    cb(jsonResp("{\"count\":" + std::to_string(count) + ",\"sum\":" +
                std::to_string(sum) + "}"));
}

void handleTransfer(const HttpRequestPtr& req,
                    std::function<void(const HttpResponsePtr&)>&& cb)
{
    json in;
    try {
        in = json::parse(req->body());
    } catch (...) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    bool okReq = in.is_object() && in.contains("from") && in.contains("to") &&
                 in.contains("amount") && in["from"].is_number_integer() &&
                 in["to"].is_number_integer() && in["amount"].is_number_integer();
    if (!okReq) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    int from = in["from"].get<int>();
    int to = in["to"].get<int>();
    long long amount = in["amount"].get<long long>();
    if (from < 1 || from > 10 || to < 1 || to > 10 || from == to || amount <= 0) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    PgConn pc(state().pg);
    auto fail = [&](int status, const char* msg) {
        PQclear(PQexec(pc.conn, "ROLLBACK"));
        cb(jsonResp(msg, status));
    };
    PGresult* r = PQexec(pc.conn, "BEGIN");
    if (!r || PQresultStatus(r) != PGRES_COMMAND_OK) {
        if (r) PQclear(r);
        cb(jsonResp("{\"error\":\"db error\"}", 500));
        return;
    }
    PQclear(r);
    int aId = from < to ? from : to;
    int bId = from < to ? to : from;
    auto getBal = [&](int id, long long& bal) -> bool {
        PGresult* qr = query1(pc.conn,
            "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", std::to_string(id));
        if (!qr || PQresultStatus(qr) != PGRES_TUPLES_OK || PQntuples(qr) != 1) {
            if (qr) PQclear(qr);
            return false;
        }
        bal = std::atoll(PQgetvalue(qr, 0, 0));
        PQclear(qr);
        return true;
    };
    long long balA = 0, balB = 0;
    if (!getBal(aId, balA) || !getBal(bId, balB)) {
        fail(500, "{\"error\":\"db error\"}");
        return;
    }
    long long balFrom = (from == aId) ? balA : balB;
    if (balFrom < amount) {
        fail(400, "{\"error\":\"insufficient\"}");
        return;
    }
    std::string amtStr = std::to_string(amount);
    std::string fromStr = std::to_string(from);
    std::string toStr = std::to_string(to);
    const char* vMinus[2] = {amtStr.c_str(), fromStr.c_str()};
    r = PQexecParams(pc.conn, "UPDATE accounts SET balance = balance - $1 WHERE id = $2",
                     2, nullptr, vMinus, nullptr, nullptr, 0);
    if (!r || PQresultStatus(r) != PGRES_COMMAND_OK) {
        if (r) PQclear(r);
        fail(500, "{\"error\":\"db error\"}");
        return;
    }
    PQclear(r);
    const char* vPlus[2] = {amtStr.c_str(), toStr.c_str()};
    r = PQexecParams(pc.conn, "UPDATE accounts SET balance = balance + $1 WHERE id = $2",
                     2, nullptr, vPlus, nullptr, nullptr, 0);
    if (!r || PQresultStatus(r) != PGRES_COMMAND_OK) {
        if (r) PQclear(r);
        fail(500, "{\"error\":\"db error\"}");
        return;
    }
    PQclear(r);
    r = PQexec(pc.conn, "COMMIT");
    if (!r || PQresultStatus(r) != PGRES_COMMAND_OK) {
        if (r) PQclear(r);
        fail(500, "{\"error\":\"db error\"}");
        return;
    }
    PQclear(r);
    cb(jsonResp("{\"ok\":true}"));
}
