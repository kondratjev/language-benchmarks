#include "app.h"

#include <graphqlparser/Ast.h>
#include <graphqlparser/GraphQLParser.h>
#include <nlohmann/json.hpp>

#include <cstdlib>
#include <string>
#include <vector>

using json = nlohmann::json;
namespace gql = facebook::graphql;
namespace ast = facebook::graphql::ast;

namespace {

struct LinkRow {
    bool found = false;
    long long id = 0;
    std::string code;
    std::string url;
};

struct StatsRow {
    bool found = false;
    long long clicks = 0;
    long long updatedAt = 0;
};

std::string errorsJson(const std::string& msg)
{
    return "{\"errors\":[{\"message\":\"" + jsonEscape(msg) + "\"}]}";
}

std::string responseKey(const ast::Field& f)
{
    const ast::Name* alias = f.getAlias();
    return alias ? alias->getValue() : f.getName().getValue();
}

LinkRow resolveLink(PGconn* c, const std::string& code)
{
    LinkRow row;
    const char* vals[1] = {code.c_str()};
    PGresult* r = PQexecParams(c, "SELECT id, code, url FROM links WHERE code = $1",
                               1, nullptr, vals, nullptr, nullptr, 0);
    if (r && PQresultStatus(r) == PGRES_TUPLES_OK && PQntuples(r) == 1) {
        row.found = true;
        row.id = std::atoll(PQgetvalue(r, 0, 0));
        row.code = PQgetvalue(r, 0, 1);
        row.url = PQgetvalue(r, 0, 2);
    }
    if (r) PQclear(r);
    return row;
}

StatsRow resolveStats(PGconn* c, long long linkId)
{
    StatsRow row;
    std::string idStr = std::to_string(linkId);
    const char* vals[1] = {idStr.c_str()};
    PGresult* r = PQexecParams(c,
                               "SELECT clicks, updated_at FROM link_stats WHERE link_id = $1",
                               1, nullptr, vals, nullptr, nullptr, 0);
    if (r && PQresultStatus(r) == PGRES_TUPLES_OK && PQntuples(r) == 1) {
        row.found = true;
        row.clicks = std::atoll(PQgetvalue(r, 0, 0));
        row.updatedAt = std::atoll(PQgetvalue(r, 0, 1));
    }
    if (r) PQclear(r);
    return row;
}

std::string joinObject(const std::vector<std::string>& parts)
{
    std::string out = "{";
    for (size_t i = 0; i < parts.size(); ++i) {
        if (i) out.push_back(',');
        out += parts[i];
    }
    out.push_back('}');
    return out;
}

std::string execLink(const ast::SelectionSet& sel, const LinkRow& link, PGconn* c,
                     std::string& error);
std::string execStats(const ast::SelectionSet& sel, const StatsRow& stats,
                      const LinkRow& parent, PGconn* c, std::string& error);

// Object resolvers return JSON text, or "" with `error` set. Selection order
// in the AST becomes response field order.
std::string execLink(const ast::SelectionSet& sel, const LinkRow& link, PGconn* c,
                     std::string& error)
{
    std::vector<std::string> parts;
    for (const auto& selPtr : sel.getSelections()) {
        const auto* f = dynamic_cast<const ast::Field*>(selPtr.get());
        if (!f) {
            error = "Fragments are not supported";
            return {};
        }
        std::string name = f->getName().getValue();
        std::string key = "\"" + jsonEscape(responseKey(*f)) + "\":";
        if ((name == "code" || name == "url") && !f->getSelectionSet()) {
            const std::string& v = (name == "code") ? link.code : link.url;
            parts.push_back(key + "\"" + jsonEscape(v) + "\"");
        } else if (name == "stats" && f->getSelectionSet()) {
            StatsRow stats = resolveStats(c, link.id);
            if (!stats.found) {
                parts.push_back(key + "null");
            } else {
                std::string v = execStats(*f->getSelectionSet(), stats, link, c, error);
                if (!error.empty()) return {};
                parts.push_back(key + v);
            }
        } else if (name == "code" || name == "url" || name == "stats") {
            error = "Field '" + name + "' has invalid selection set";
            return {};
        } else {
            error = "Unknown field '" + name + "' on type 'Link'";
            return {};
        }
    }
    return joinObject(parts);
}

std::string execStats(const ast::SelectionSet& sel, const StatsRow& stats,
                      const LinkRow& parent, PGconn* c, std::string& error)
{
    std::vector<std::string> parts;
    for (const auto& selPtr : sel.getSelections()) {
        const auto* f = dynamic_cast<const ast::Field*>(selPtr.get());
        if (!f) {
            error = "Fragments are not supported";
            return {};
        }
        std::string name = f->getName().getValue();
        std::string key = "\"" + jsonEscape(responseKey(*f)) + "\":";
        if ((name == "clicks" || name == "updatedAt") && !f->getSelectionSet()) {
            long long v = (name == "clicks") ? stats.clicks : stats.updatedAt;
            parts.push_back(key + std::to_string(v));
        } else if (name == "link" && f->getSelectionSet()) {
            std::string v = execLink(*f->getSelectionSet(), parent, c, error);
            if (!error.empty()) return {};
            parts.push_back(key + v);
        } else if (name == "clicks" || name == "updatedAt" || name == "link") {
            error = "Field '" + name + "' has invalid selection set";
            return {};
        } else {
            error = "Unknown field '" + name + "' on type 'LinkStats'";
            return {};
        }
    }
    return joinObject(parts);
}

}  // namespace

void handleGraphQL(const HttpRequestPtr& req,
                   std::function<void(const HttpResponsePtr&)>&& cb)
{
    json in;
    try {
        in = json::parse(req->body());
    } catch (...) {
        cb(jsonResp(errorsJson("Request body is not valid JSON"), 400));
        return;
    }
    if (!in.is_object() || !in.contains("query") || !in["query"].is_string()) {
        cb(jsonResp(errorsJson("Missing 'query' string"), 400));
        return;
    }
    std::string query = in["query"].get<std::string>();

    const char* parseError = nullptr;
    auto docNode = gql::parseString(query.c_str(), &parseError);
    if (!docNode) {
        std::string msg = parseError ? parseError : "Parse error";
        if (parseError) std::free(const_cast<char*>(parseError));
        cb(jsonResp(errorsJson(msg)));  // GraphQL errors/details: HTTP 200
        return;
    }
    const auto* doc = dynamic_cast<const ast::Document*>(docNode.get());
    if (!doc) {
        cb(jsonResp(errorsJson("Expected a GraphQL document")));
        return;
    }
    const ast::OperationDefinition* op = nullptr;
    for (const auto& def : doc->getDefinitions()) {
        if (const auto* o = dynamic_cast<const ast::OperationDefinition*>(def.get())) {
            op = o;
            break;
        }
    }
    if (!op) {
        cb(jsonResp(errorsJson("No operation definition found")));
        return;
    }
    if (std::string(op->getOperation()) != "query") {
        cb(jsonResp(errorsJson("Only query operations are supported")));
        return;
    }

    PgConn pc(state().pg);
    std::vector<std::string> parts;
    std::string error;
    for (const auto& selPtr : op->getSelectionSet().getSelections()) {
        const auto* f = dynamic_cast<const ast::Field*>(selPtr.get());
        if (!f) {
            error = "Fragments are not supported";
            break;
        }
        std::string name = f->getName().getValue();
        std::string key = "\"" + jsonEscape(responseKey(*f)) + "\":";
        if (name != "link") {
            error = "Unknown field '" + name + "' on type 'Query'";
            break;
        }
        if (!f->getSelectionSet()) {
            error = "Field 'link' requires a selection set";
            break;
        }
        std::string code;
        bool haveCode = false;
        if (f->getArguments()) {
            for (const auto& arg : *f->getArguments()) {
                if (std::string(arg->getName().getValue()) != "code") continue;
                const auto* sv =
                    dynamic_cast<const ast::StringValue*>(&arg->getValue());
                if (!sv) {
                    error = "Argument 'code' must be a string literal";
                    break;
                }
                code = sv->getValue();
                haveCode = true;
            }
        }
        if (!error.empty()) break;
        if (!haveCode) {
            error = "Field 'link' requires argument 'code'";
            break;
        }
        LinkRow link = resolveLink(pc.conn, code);
        if (!link.found) {
            parts.push_back(key + "null");
            continue;
        }
        std::string v = execLink(*f->getSelectionSet(), link, pc.conn, error);
        if (!error.empty()) break;
        parts.push_back(key + v);
    }
    if (!error.empty()) {
        cb(jsonResp(errorsJson(error)));
        return;
    }
    cb(jsonResp("{\"data\":" + joinObject(parts) + "}"));
}
