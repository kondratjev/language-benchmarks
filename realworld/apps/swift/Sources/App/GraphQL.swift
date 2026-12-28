import Foundation
import GraphQL
import HTTPTypes
import Hummingbird
import HummingbirdRouter
import NIOCore
import PostgresNIO

/// Source object for the `Link` GraphQL type (mirrors Go `gqlLink`, go/graphql.go).
/// Carries AppState so the nested `stats` resolver can query Postgres
/// (Go does the same via `gqlLink.app`).
final class GqlLink: Sendable {
    let state: AppState
    let id: Int64
    let code: String
    let url: String

    init(state: AppState, id: Int64, code: String, url: String) {
        self.state = state
        self.id = id
        self.code = code
        self.url = url
    }
}

/// Source object for the `LinkStats` GraphQL type. `parent` is the owning
/// link, reused verbatim by `LinkStats.link` (Go behaviour).
public final class GqlStats: Sendable {
    let parent: GqlLink
    let clicks: Int
    let updatedAt: Int // unix seconds; GraphQLInt is 32-bit

    init(parent: GqlLink, clicks: Int, updatedAt: Int) {
        self.parent = parent
        self.clicks = clicks
        self.updatedAt = updatedAt
    }
}

/// POST /graphql — mirrors Go `graphqlHandler` (go/graphql.go):
/// body `{query, variables, operationName}`; bad/empty body ->
/// 400 `{"errors":[{"message":"bad request"}]}`; otherwise execution result
/// (`{"data":...}`, plus `errors` when present) with 200 and
/// `Content-Type: application/json`.
///
/// Uses core GraphQLSwift (`graphql(schema:request:context:...)`) directly,
/// NOT the GraphQLHummingbird adapter: that product is not linked in
/// Package.swift, and its HTTP handler deviates from this contract (it
/// throws HTTPError for a missing Accept/content-type and serves GraphiQL on
/// GET). Context plumbing is explicit here: AppState is passed as the
/// GraphQL `context` and cast back in the Query.link resolver.
struct GraphQLController: RouterController, Sendable {
    typealias Context = BasicRouterRequestContext

    let state: AppState
    let schema: GraphQLSchema

    init(state: AppState) {
        self.state = state
        self.schema = Self.buildSchema()
    }

    var body: some RouterMiddleware<Context> {
        Post("graphql") { request, _ in
            await self.handleGraphQL(request)
        }
    }

    /// Register on a plain `Router`/`RouterGroup` (RouterMethods) instead of RouterBuilder.
    func register<R: RouterMethods>(on router: R) {
        router.post("graphql") { request, _ in
            await self.handleGraphQL(request)
        }
    }

    // MARK: - Handler

    public func handleGraphQL(_ request: Request) async -> Response {
        var request = request
        guard
            let buffer = try? await request.collectBody(upTo: 1 << 20),
            let gqlRequest = try? JSONDecoder().decode(
                GraphQLRequest.self,
                from: Data([UInt8](buffer.readableBytesView))
            ),
            !gqlRequest.query.isEmpty
        else {
            return Self.badRequestResponse
        }

        let operationName = gqlRequest.operationName.flatMap { $0.isEmpty ? nil : $0 }
        let result: GraphQLResult
        do {
            result = try await graphql(
                schema: schema,
                request: gqlRequest.query,
                context: state,
                variableValues: gqlRequest.variables,
                operationName: operationName
            )
        } catch let error as GraphQLError {
            // Parse errors: Go's graphql.Do returns these in-band with 200.
            result = GraphQLResult(data: nil, errors: [error])
        } catch {
            result = GraphQLResult(data: nil, errors: [GraphQLError(message: error.localizedDescription)])
        }

        guard let data = try? GraphQLJSONEncoder().encode(result) else {
            return Response(
                status: .internalServerError,
                headers: [.contentType: "application/json"],
                body: ResponseBody(byteBuffer: ByteBuffer(string: "{\"errors\":[{\"message\":\"marshal error\"}]}"))
            )
        }
        return Response(
            status: .ok,
            headers: [.contentType: "application/json"],
            body: ResponseBody(byteBuffer: ByteBuffer(bytes: [UInt8](data)))
        )
    }

    public static let badRequestResponse = Response(
        status: .badRequest,
        headers: [.contentType: "application/json"],
        body: ResponseBody(byteBuffer: ByteBuffer(string: "{\"errors\":[{\"message\":\"bad request\"}]}"))
    )

    // MARK: - Schema (Link <-> LinkStats circular: fields are lazy closures)

    public static func buildSchema() -> GraphQLSchema {
        var linkType: GraphQLObjectType!

        let linkResolve: GraphQLFieldResolve = { _, args, context, _ in
            guard let state = context as? AppState else {
                throw GraphQLError(message: "app not configured")
            }
            let code = args["code"].string ?? ""
            return try await fetchLink(state: state, code: code)
        }
        let statsResolve: GraphQLFieldResolve = { source, _, _, _ in
            guard let link = source as? GqlLink else { return nil }
            return try await fetchStats(link: link)
        }

        // try!: type/field names below are static literals; a failure here is a
        // programming error that should abort startup (Go panics the same way).
        let statsType = try! GraphQLObjectType(
            name: "LinkStats",
            fields: {
                [
                    "clicks": GraphQLField(
                        type: GraphQLNonNull(GraphQLInt),
                        resolve: { source, _, _, _ in (source as? GqlStats)?.clicks }
                    ),
                    "updatedAt": GraphQLField(
                        type: GraphQLNonNull(GraphQLInt),
                        resolve: { source, _, _, _ in (source as? GqlStats)?.updatedAt }
                    ),
                    "link": GraphQLField(
                        type: linkType,
                        resolve: { source, _, _, _ in (source as? GqlStats)?.parent }
                    ),
                ]
            }
        )

        linkType = try! GraphQLObjectType(
            name: "Link",
            fields: {
                [
                    "code": GraphQLField(
                        type: GraphQLNonNull(GraphQLString),
                        resolve: { source, _, _, _ in (source as? GqlLink)?.code }
                    ),
                    "url": GraphQLField(
                        type: GraphQLNonNull(GraphQLString),
                        resolve: { source, _, _, _ in (source as? GqlLink)?.url }
                    ),
                    "stats": GraphQLField(
                        type: statsType, // nullable: null when no link_stats row (Go)
                        resolve: statsResolve
                    ),
                ]
            }
        )

        let queryType = try! GraphQLObjectType(
            name: "Query",
            fields: [
                "link": GraphQLField(
                    type: linkType, // nullable: null when no links row (Go)
                    args: ["code": GraphQLArgument(type: GraphQLNonNull(GraphQLString))],
                    resolve: linkResolve
                ),
            ]
        )

        return try! GraphQLSchema(query: queryType)
    }

    // MARK: - Postgres resolvers (same SQL as Go graphql.go)

    public static func fetchLink(state: AppState, code: String) async throws -> GqlLink? {
        let rows = try await state.postgres.query(
            "SELECT id, code, url FROM links WHERE code = \(code)"
        )
        for try await row in rows {
            let (id, gotCode, url) = try row.decode((Int64, String, String).self)
            return GqlLink(state: state, id: id, code: gotCode, url: url)
        }
        return nil
    }

    public static func fetchStats(link: GqlLink) async throws -> GqlStats? {
        let rows = try await link.state.postgres.query(
            "SELECT clicks, updated_at FROM link_stats WHERE link_id = \(link.id)"
        )
        for try await row in rows {
            let (clicks, updatedAt) = try row.decode((Int64, Int64).self)
            return GqlStats(
                parent: link,
                clicks: Int(clamping: clicks),
                updatedAt: Int(clamping: updatedAt)
            )
        }
        return nil
    }
}
