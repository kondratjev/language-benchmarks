import graphql.ExecutionInput
import graphql.GraphQL
import graphql.schema.DataFetcher
import graphql.schema.idl.RuntimeWiring
import graphql.schema.idl.SchemaGenerator
import graphql.schema.idl.SchemaParser
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private val graphqlSdl = """
    type Link { code: String!, url: String!, stats: LinkStats }
    type LinkStats { clicks: Int!, updatedAt: Int!, link: Link }
    type Query { link(code: String!): Link }
""".trimIndent()

internal val graphqlEngine: GraphQL by lazy {
    val wiring = RuntimeWiring.newRuntimeWiring()
        .type("Query") { b ->
            b.dataFetcher("link", DataFetcher { env ->
                val code = env.getArgument<String>("code")
                ds.connection.use { c ->
                    c.prepareStatement("SELECT id, code, url FROM links WHERE code = ?").use { ps ->
                        ps.setString(1, code)
                        ps.executeQuery().use { rs ->
                            if (!rs.next()) null else linkedMapOf<String, Any?>(
                                "id" to rs.getLong(1),
                                "code" to rs.getString(2),
                                "url" to rs.getString(3),
                            )
                        }
                    }
                }
            })
        }
        .type("Link") { b ->
            b.dataFetcher("code", DataFetcher { env -> env.getSource<Map<*, *>>()!!.get("code") })
            b.dataFetcher("url", DataFetcher { env -> env.getSource<Map<*, *>>()!!.get("url") })
            b.dataFetcher("stats", DataFetcher { env ->
                val link = env.getSource<Map<*, *>>()!!
                val linkId = (link["id"] as Number).toLong()
                ds.connection.use { c ->
                    c.prepareStatement("SELECT clicks, updated_at FROM link_stats WHERE link_id = ?").use { ps ->
                        ps.setLong(1, linkId)
                        ps.executeQuery().use { rs ->
                            if (!rs.next()) null else linkedMapOf<String, Any?>(
                                "clicks" to rs.getInt(1),
                                "updatedAt" to rs.getLong(2).toInt(),
                                "link" to link,
                            )
                        }
                    }
                }
            })
        }
        .type("LinkStats") { b ->
            b.dataFetcher("clicks", DataFetcher { env -> env.getSource<Map<*, *>>()!!.get("clicks") })
            b.dataFetcher("updatedAt", DataFetcher { env -> env.getSource<Map<*, *>>()!!.get("updatedAt") })
            b.dataFetcher("link", DataFetcher { env -> env.getSource<Map<*, *>>()!!.get("link") })
        }
        .build()
    val registry = SchemaParser().parse(graphqlSdl)
    val schema = SchemaGenerator().makeExecutableSchema(registry, wiring)
    GraphQL.newGraphQL(schema).build()
}

internal fun executeGraphql(query: String): String {
    val result = graphqlEngine.execute(ExecutionInput.newExecutionInput().query(query).build())
    return json.encodeToString(toJsonElement(result.toSpecification()))
}

private fun toJsonElement(value: Any?): JsonElement = when (value) {
    null -> JsonNull
    is Map<*, *> -> buildJsonObject {
        for ((k, v) in value) put(k.toString(), toJsonElement(v))
    }
    is Iterable<*> -> buildJsonArray { for (v in value) add(toJsonElement(v)) }
    is Number -> JsonPrimitive(value)
    is Boolean -> JsonPrimitive(value)
    else -> JsonPrimitive(value.toString())
}
