import 'dart:convert';
import 'dart:typed_data';

import 'package:graphql_schema2/graphql_schema2.dart';
import 'package:graphql_server2/graphql_server2.dart';
import 'package:postgres/postgres.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

// GraphQL schema mirrors Go graphql.go exactly:
//   Query.link(code: String!) -> Link{code,url,stats}
//   LinkStats{clicks, updatedAt, link}
// Executed by package:graphql_server2 over package:graphql_schema2.

const _jsonHeaders = {'content-type': 'application/json'};

class _Link {
  final int id;
  final String code;
  final String url;
  _Link(this.id, this.code, this.url);
}

class _Stats {
  final _Link parent;
  final int clicks;
  final int updatedAt;
  _Stats(this.parent, this.clicks, this.updatedAt);
}

int _int(Object? v) => (v as num).toInt();

Future<_Link?> _loadLink(App app, String code) async {
  final res = await app.pg.execute(
    Sql('SELECT id, code, url FROM links WHERE code = \$1', types: [Type.text]),
    parameters: [code],
  );
  if (res.isEmpty) return null;
  final row = res.first;
  return _Link(_int(row[0]), row[1] as String, row[2] as String);
}

Future<_Stats?> _loadStats(App app, _Link link) async {
  final res = await app.pg.execute(
    Sql(
      'SELECT clicks, updated_at FROM link_stats WHERE link_id = \$1',
      types: [Type.integer],
    ),
    parameters: [link.id],
  );
  if (res.isEmpty) return null;
  final row = res.first;
  return _Stats(link, _int(row[0]), _int(row[1]));
}

// Resolvers only receive (obj, args), so the schema closes over App.
// One App per isolate in this stack (bin/server.dart spawns workers that
// each createApp()); cache the built GraphQL per App identity instead of
// rebuilding the schema (introspection reflection included) per request.
App? _cachedApp;
GraphQL? _cachedGraphQL;

GraphQL _graphQLFor(App app) {
  if (!identical(_cachedApp, app)) {
    _cachedApp = app;
    _cachedGraphQL = _buildGraphQL(app);
  }
  return _cachedGraphQL!;
}

GraphQL _buildGraphQL(App app) {
  // Link <-> LinkStats reference each other; create both shells first and
  // add fields after, mirroring Go's FieldsThunk cycle.
  final linkType = objectType('Link');
  final linkStatsType = objectType('LinkStats');

  linkType.fields.addAll([
    field(
      'code',
      graphQLString.nonNullable(),
      resolve: (obj, _) => (obj as _Link).code,
    ),
    field(
      'url',
      graphQLString.nonNullable(),
      resolve: (obj, _) => (obj as _Link).url,
    ),
    field<dynamic, dynamic>(
      'stats',
      linkStatsType,
      resolve: (obj, _) => _loadStats(app, obj as _Link),
    ),
  ]);

  linkStatsType.fields.addAll([
    field(
      'clicks',
      graphQLInt.nonNullable(),
      resolve: (obj, _) => (obj as _Stats).clicks,
    ),
    field(
      'updatedAt',
      graphQLInt.nonNullable(),
      resolve: (obj, _) => (obj as _Stats).updatedAt,
    ),
    // Go returns the cached parent link object, no re-query.
    field<dynamic, dynamic>(
      'link',
      linkType,
      resolve: (obj, _) => (obj as _Stats).parent,
    ),
  ]);

  final schema = graphQLSchema(
    queryType: objectType(
      'Query',
      fields: [
        field<dynamic, dynamic>(
          'link',
          linkType,
          inputs: [GraphQLFieldInput('code', graphQLString.nonNullable())],
          resolve: (_, args) => _loadLink(app, args['code'] as String),
        ),
      ],
    ),
  );
  return GraphQL(schema);
}

Response _badRequest() => Response(
  400,
  body: '{"errors":[{"message":"bad request"}]}',
  headers: _jsonHeaders,
);

Response _errorsOnly(List<Map<String, String>> errors) =>
    Response.ok(jsonEncode({'errors': errors}), headers: _jsonHeaders);

// POST /graphql — mirrors Go handler: body capped at 1MiB, bad JSON or
// empty query -> 400 {"errors":[{"message":"bad request"}]}; otherwise
// 200 with {"data":...} (parse/execute errors -> {"errors":[...]} only).
Future<Response> graphqlHandler(
  App app,
  Request req,
  Map<String, String> params,
) async {
  Object? decoded;
  try {
    final bytes = await req.read().fold<BytesBuilder>(
      BytesBuilder(copy: false),
      (b, chunk) => b..add(chunk),
    );
    final all = bytes.takeBytes();
    if (all.length > (1 << 20)) return _badRequest();
    decoded = jsonDecode(utf8.decode(all));
  } catch (_) {
    return _badRequest();
  }
  if (decoded is! Map) return _badRequest();
  final query = decoded['query'];
  if (query is! String || query.isEmpty) return _badRequest();

  final rawVars = decoded['variables'];
  final variables = rawVars is Map
      ? rawVars.map<String, dynamic>((k, v) => MapEntry(k.toString(), v))
      : <String, dynamic>{};
  final rawOp = decoded['operationName'];
  final operationName = rawOp is String && rawOp.isNotEmpty ? rawOp : null;

  try {
    final result = await _graphQLFor(app).parseAndExecute(
      query,
      operationName: operationName,
      variableValues: variables,
    );
    return Response.ok(jsonEncode({'data': result}), headers: _jsonHeaders);
  } on GraphQLException catch (e) {
    return _errorsOnly([
      for (final err in e.errors) {'message': err.message},
    ]);
  } catch (e) {
    return _errorsOnly([
      {'message': e.toString()},
    ]);
  }
}
