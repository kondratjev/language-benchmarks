import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpExchange;
import graphql.ExecutionInput;
import graphql.ExecutionResult;
import graphql.GraphQL;
import graphql.schema.GraphQLSchema;
import graphql.schema.idl.RuntimeWiring;
import graphql.schema.idl.SchemaGenerator;
import graphql.schema.idl.SchemaParser;
import graphql.schema.idl.TypeDefinitionRegistry;

import java.io.IOException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.LinkedHashMap;
import java.util.Map;

final class Graphql {
    private static final String SDL = """
            type Link { code: String!, url: String!, stats: LinkStats }
            type LinkStats { clicks: Int!, updatedAt: Int!, link: Link }
            type Query { link(code: String!): Link }
            """;

    private static final GraphQL GRAPHQL = build();

    private static GraphQL build() {
        RuntimeWiring wiring = RuntimeWiring.newRuntimeWiring()
                .type("Query", b -> b.dataFetcher("link", env -> {
                    String code = env.getArgument("code");
                    try (Connection c = Db.ds.getConnection();
                         PreparedStatement ps = c.prepareStatement(
                                 "SELECT id, code, url FROM links WHERE code = ?")) {
                        ps.setString(1, code);
                        try (ResultSet rs = ps.executeQuery()) {
                            if (!rs.next()) return null;
                            Map<String, Object> link = new LinkedHashMap<>();
                            link.put("id", rs.getLong(1));
                            link.put("code", rs.getString(2));
                            link.put("url", rs.getString(3));
                            return link;
                        }
                    }
                }))
                .type("Link", b -> b
                        .dataFetcher("code", env -> ((Map<?, ?>) env.getSource()).get("code"))
                        .dataFetcher("url", env -> ((Map<?, ?>) env.getSource()).get("url"))
                        .dataFetcher("stats", env -> {
                            Map<?, ?> link = (Map<?, ?>) env.getSource();
                            long linkId = ((Number) link.get("id")).longValue();
                            try (Connection c = Db.ds.getConnection();
                                 PreparedStatement ps = c.prepareStatement(
                                         "SELECT clicks, updated_at FROM link_stats WHERE link_id = ?")) {
                                ps.setLong(1, linkId);
                                try (ResultSet rs = ps.executeQuery()) {
                                    if (!rs.next()) return null;
                                    Map<String, Object> stats = new LinkedHashMap<>();
                                    stats.put("clicks", rs.getInt(1));
                                    stats.put("updatedAt", (int) rs.getLong(2));
                                    stats.put("link", link);
                                    return stats;
                                }
                            }
                        }))
                .type("LinkStats", b -> b
                        .dataFetcher("clicks", env -> ((Map<?, ?>) env.getSource()).get("clicks"))
                        .dataFetcher("updatedAt", env -> ((Map<?, ?>) env.getSource()).get("updatedAt"))
                        .dataFetcher("link", env -> ((Map<?, ?>) env.getSource()).get("link")))
                .build();
        TypeDefinitionRegistry registry = new SchemaParser().parse(SDL);
        GraphQLSchema schema = new SchemaGenerator().makeExecutableSchema(registry, wiring);
        return GraphQL.newGraphQL(schema).build();
    }

    static void handle(HttpExchange ex) throws IOException {
        String query;
        try {
            JsonNode root = Main.MAPPER.readTree(Http.readAll(ex, 1 << 20));
            query = root != null && root.has("query") && root.get("query").isTextual()
                    ? root.get("query").asText() : null;
        } catch (Exception e) {
            query = null;
        }
        if (query == null) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        ExecutionResult result = GRAPHQL.execute(
                ExecutionInput.newExecutionInput().query(query).build());
        Http.sendJson(ex, 200, Main.MAPPER.writeValueAsString(result.toSpecification()));
    }
}
