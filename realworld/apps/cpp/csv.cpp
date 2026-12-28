#include "app.h"

#include <string>
#include <string_view>
#include <vector>

namespace {

// RFC4180 state machine: quoted fields may embed commas, doubled quotes and
// CR/LF; row terminators CRLF or LF. Returns false on malformed quoting.
bool parseCsv(std::string_view input, std::vector<std::vector<std::string>>& rows)
{
    enum State { Start, Unquoted, Quoted, QuoteSeen };
    State state = Start;
    std::vector<std::string> row;
    std::string field;

    auto endField = [&]() {
        row.push_back(std::move(field));
        field.clear();
        state = Start;
    };
    auto endRow = [&]() {
        endField();
        rows.push_back(std::move(row));
        row.clear();
    };

    size_t i = 0;
    while (i < input.size()) {
        char c = input[i];
        switch (state) {
            case Start:
                if (c == '"') {
                    state = Quoted;
                } else if (c == ',') {
                    endField();
                } else if (c == '\r' || c == '\n') {
                    if (c == '\r' && i + 1 < input.size() && input[i + 1] == '\n') ++i;
                    endRow();
                } else {
                    field.push_back(c);
                    state = Unquoted;
                }
                break;
            case Unquoted:
                if (c == ',') {
                    endField();
                } else if (c == '\r' || c == '\n') {
                    if (c == '\r' && i + 1 < input.size() && input[i + 1] == '\n') ++i;
                    endRow();
                } else if (c == '"') {
                    return false;
                } else {
                    field.push_back(c);
                }
                break;
            case Quoted:
                if (c == '"') {
                    state = QuoteSeen;
                } else {
                    field.push_back(c);
                }
                break;
            case QuoteSeen:
                if (c == '"') {
                    field.push_back('"');
                    state = Quoted;
                } else if (c == ',') {
                    endField();
                } else if (c == '\r' || c == '\n') {
                    if (c == '\r' && i + 1 < input.size() && input[i + 1] == '\n') ++i;
                    endRow();
                } else {
                    return false;
                }
                break;
        }
        ++i;
    }
    if (state == Quoted) return false;
    if (state == Unquoted || state == QuoteSeen || !row.empty() || !field.empty()) {
        endRow();
    }
    return true;
}

bool parseId(const std::string& s, int& out)
{
    if (s.empty()) return false;
    try {
        size_t pos = 0;
        long long v = std::stoll(s, &pos);
        if (pos != s.size() || v < -2147483648LL || v > 2147483647LL) return false;
        out = static_cast<int>(v);
        return true;
    } catch (...) {
        return false;
    }
}

void appendCsvField(std::string& out, const std::string& s)
{
    if (s.find_first_of(",\"\r\n") == std::string::npos) {
        out += s;
        return;
    }
    out.push_back('"');
    for (char c : s) {
        if (c == '"') out.push_back('"');
        out.push_back(c);
    }
    out.push_back('"');
}

std::string buildCsvExport()
{
    std::string out;
    out.reserve(365789);
    auto row = [&out](const std::string& id, const std::string& name,
                      const std::string& quote, const std::string& note) {
        appendCsvField(out, id);
        out.push_back(',');
        appendCsvField(out, name);
        out.push_back(',');
        appendCsvField(out, quote);
        out.push_back(',');
        appendCsvField(out, note);
        out += "\r\n";
    };
    row("id", "name", "quote", "note");
    for (int i = 1; i <= 10000; ++i) {
        std::string quote;
        if (i % 997 == 0) {
            quote = "he said \"hi, there\"";
        } else if (i % 991 == 0) {
            quote = "line1\nline2";
        } else {
            quote = "quote-" + std::to_string(i);
        }
        std::string note = (i % 991 == 0) ? "multi,part" : "note-" + std::to_string(i);
        row(std::to_string(i), "user-" + std::to_string(i), quote, note);
    }
    return out;
}

struct CsvRecord {
    int id;
    std::string name;
    std::string quote;
    std::string note;
};

bool execOk(PGconn* c, const char* sql)
{
    PGresult* r = PQexec(c, sql);
    bool ok = r && PQresultStatus(r) == PGRES_COMMAND_OK;
    if (r) PQclear(r);
    return ok;
}

}  // namespace

void handleCsvImport(const HttpRequestPtr& req,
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
    std::string content(uploaded[0].fileContent());

    std::vector<std::vector<std::string>> parsed;
    if (!parseCsv(content, parsed) || parsed.empty()) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    const std::vector<std::string> header = {"id", "name", "quote", "note"};
    if (parsed[0] != header) {
        cb(jsonResp("{\"error\":\"bad request\"}", 400));
        return;
    }
    std::vector<CsvRecord> records;
    records.reserve(parsed.size() - 1);
    long long checksum = 0;
    for (size_t i = 1; i < parsed.size(); ++i) {
        if (parsed[i].size() != 4) {
            cb(jsonResp("{\"error\":\"bad request\"}", 400));
            return;
        }
        int id = 0;
        if (!parseId(parsed[i][0], id)) {
            cb(jsonResp("{\"error\":\"bad request\"}", 400));
            return;
        }
        checksum += id;
        records.push_back({id, parsed[i][1], parsed[i][2], parsed[i][3]});
    }

    std::string resultBody;
    int status = 200;
    {
        PgConn pc(state().pg);
        PGconn* c = pc.conn;
        bool ok = execOk(c, "BEGIN");
        constexpr size_t kChunk = 500;
        for (size_t start = 0; ok && start < records.size(); start += kChunk) {
            size_t n = records.size() - start < kChunk ? records.size() - start : kChunk;
            std::string sql = "INSERT INTO csv_items(id,name,quote,note) VALUES ";
            sql.reserve(sql.size() + n * 32);
            for (size_t i = 0; i < n; ++i) {
                if (i) sql.push_back(',');
                sql += "($" + std::to_string(4 * i + 1) + ",$" +
                       std::to_string(4 * i + 2) + ",$" + std::to_string(4 * i + 3) +
                       ",$" + std::to_string(4 * i + 4) + ")";
            }
            sql += " ON CONFLICT (id) DO NOTHING";
            std::vector<std::string> store;
            store.reserve(4 * n);
            for (size_t i = 0; i < n; ++i) {
                const auto& r = records[start + i];
                store.push_back(std::to_string(r.id));
                store.push_back(r.name);
                store.push_back(r.quote);
                store.push_back(r.note);
            }
            std::vector<const char*> vals;
            std::vector<int> lens;
            vals.reserve(store.size());
            lens.reserve(store.size());
            for (const auto& s : store) {
                vals.push_back(s.c_str());
                lens.push_back(static_cast<int>(s.size()));
            }
            PGresult* r = PQexecParams(c, sql.c_str(), static_cast<int>(vals.size()),
                                       nullptr, vals.data(), lens.data(), nullptr, 0);
            ok = r && PQresultStatus(r) == PGRES_COMMAND_OK;
            if (r) PQclear(r);
        }
        if (ok) {
            ok = execOk(c, "COMMIT");
        }
        if (!ok) {
            execOk(c, "ROLLBACK");
            resultBody = "{\"error\":\"db error\"}";
            status = 500;
        }
    }
    if (status == 200) {
        resultBody = "{\"rows\":" + std::to_string(records.size()) +
                     ",\"checksum\":" + std::to_string(checksum) + "}";
    }
    cb(jsonResp(resultBody, status));
}

void handleCsvExport(const HttpRequestPtr&,
                     std::function<void(const HttpResponsePtr&)>&& cb)
{
    cb(rawResp(std::move(buildCsvExport()), "text/csv; charset=utf-8"));
}
