import 'dart:convert';

import 'package:postgres/postgres.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

const _jsonHeaders = {'content-type': 'application/json'};

// In-flight DB loads by code, mirroring Go's singleflight.Group.
final _flights = <String, Future<String?>>{};

Future<void> _incrDbQueries(App app) async {
  try {
    await app.redis?.send_object(['INCR', 'cache:stats:db_queries']);
  } catch (_) {}
}

// Loads url from DB (counts the query, caches with PX 100ms like Go).
// Returns null on no rows; throws on DB error.
Future<String?> _load(App app, String code, String key) async {
  Result res;
  try {
    res = await app.pg.execute(
      Sql('SELECT url FROM links WHERE code = \$1', types: [Type.text]),
      parameters: [code],
    );
  } catch (_) {
    await _incrDbQueries(app);
    rethrow;
  }
  await _incrDbQueries(app);
  if (res.isEmpty) return null;
  final url = res.first[0] as String;
  try {
    await app.redis?.send_object(['SET', key, url, 'PX', '100']);
  } catch (_) {}
  return url;
}

Future<Response> cacheLink(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final code = params['code'] ?? '';
  final key = 'cache:link:$code';

  // Redis GET; hit (non-null) short-circuits. Miss/error falls through to DB.
  try {
    final cached = await app.redis?.get(key);
    if (cached != null) {
      return Response.ok(
        '${jsonEncode({'code': code, 'url': cached.toString()})}\n',
        headers: _jsonHeaders,
      );
    }
  } catch (_) {}

  var flight = _flights[code];
  if (flight == null) {
    flight = _load(app, code, key);
    _flights[code] = flight;
  }
  String? url;
  try {
    url = await flight;
  } catch (_) {
    return Response(500, body: '{"error":"db error"}', headers: _jsonHeaders);
  } finally {
    if (identical(_flights[code], flight)) _flights.remove(code);
  }
  if (url == null) {
    return Response(404, body: '{"error":"not found"}', headers: _jsonHeaders);
  }
  return Response.ok(
    '${jsonEncode({'code': code, 'url': url})}\n',
    headers: _jsonHeaders,
  );
}

Future<Response> cacheStats(
  App app,
  Request req,
  Map<String, String> params,
) async {
  var n = 0;
  try {
    final v = await app.redis?.send_object(['GET', 'cache:stats:db_queries']);
    n = v == null ? 0 : int.tryParse(v.toString()) ?? 0;
  } catch (_) {}
  return Response.ok('{"db_queries":$n}', headers: _jsonHeaders);
}
