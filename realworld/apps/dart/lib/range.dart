import 'dart:convert';

import 'package:postgres/postgres.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

// Go's json.Encoder: compact, HTML-escaped (<>& -> \u003c etc.), trailing \n.
String _goJson(Object? v) =>
    jsonEncode(v)
        .replaceAll('<', r'\u003c')
        .replaceAll('>', r'\u003e')
        .replaceAll('&', r'\u0026')
        .replaceAll(String.fromCharCode(0x2028), r'\u2028')
        .replaceAll(String.fromCharCode(0x2029), r'\u2029');

Future<Response> rangeScan(
  App app,
  Request req,
  Map<String, String> params,
) async {
  var start = 1;
  final s = req.url.queryParameters['start'];
  if (s != null && s.isNotEmpty) {
    final v = int.tryParse(s);
    if (v != null) start = v;
  }
  var length = 20;
  final l = req.url.queryParameters['len'];
  if (l != null && l.isNotEmpty) {
    final v = int.tryParse(l);
    if (v != null) length = v;
  }
  if (start < 1) start = 1;
  if (length < 1) length = 1;
  if (length > 100) length = 100;
  final Result result;
  try {
    result = await app.pg.execute(
      Sql(
        'SELECT id, code, url FROM links WHERE id >= \$1 ORDER BY id LIMIT \$2',
        types: const [Type.integer, Type.integer],
      ),
      parameters: [start, length],
    );
  } catch (_) {
    return Response(
      500,
      body: '{"error":"db error"}',
      headers: const {'content-type': 'application/json'},
    );
  }
  final items = <Map<String, Object?>>[
    for (final row in result)
      {
        'id': (row[0] as num).toInt(),
        'code': row[1] as String,
        'url': row[2] as String,
      },
  ];
  return Response(
    200,
    body: '${_goJson(items)}\n',
    headers: const {'content-type': 'application/json'},
  );
}
