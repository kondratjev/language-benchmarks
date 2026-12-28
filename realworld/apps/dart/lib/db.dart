import 'dart:convert';

import 'package:postgres/postgres.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

Response _raw(int status, String body) => Response(
  status,
  body: body,
  headers: const {'content-type': 'application/json'},
);

Response _dbError() => _raw(500, '{"error":"db error"}');
Response _badRequest() => _raw(400, '{"error":"bad request"}');

// Go's json.Encoder: compact, HTML-escaped (<>& -> \u003c etc.), trailing \n.
String _goJson(Object? v) =>
    jsonEncode(v)
        .replaceAll('<', r'\u003c')
        .replaceAll('>', r'\u003e')
        .replaceAll('&', r'\u0026')
        .replaceAll(String.fromCharCode(0x2028), r'\u2028')
        .replaceAll(String.fromCharCode(0x2029), r'\u2029');

Response _json(int status, Object? v) => _raw(status, '${_goJson(v)}\n');

int _intOf(Object? v) => (v as num).toInt();
String _strOf(Object? v) => v as String;

Future<Object?> _readJson(Request req) async {
  final body = await req.readAsString();
  return jsonDecode(body);
}

Future<Response> getLink(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Result result;
  try {
    result = await app.pg.execute(
      Sql(
        'SELECT code, url FROM links WHERE code = \$1',
        types: const [Type.text],
      ),
      parameters: [params['code'] ?? ''],
    );
  } catch (_) {
    return _dbError();
  }
  if (result.isEmpty) {
    return _raw(404, '{"error":"not found"}');
  }
  final row = result.first;
  return _json(200, {'code': _strOf(row[0]), 'url': _strOf(row[1])});
}

Future<Response> createLink(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final String url;
  try {
    final body = await _readJson(req);
    if (body is! Map ||
        body['url'] is! String ||
        (body['url'] as String).isEmpty) {
      return _badRequest();
    }
    url = body['url'] as String;
  } catch (_) {
    return _badRequest();
  }
  final code = 'gen-${app.instanceNonce}-${++app.linkCounter}';
  try {
    await app.pg.execute(
      Sql(
        'INSERT INTO links(code, url) VALUES (\$1, \$2)',
        types: const [Type.text, Type.text],
      ),
      parameters: [code, url],
    );
  } catch (_) {
    return _dbError();
  }
  return _raw(200, '{"ok":true}');
}

Future<Response> topLinks(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Result result;
  try {
    result = await app.pg.execute(
      'SELECT l.id, l.code, l.url, s.clicks, s.updated_at '
      'FROM links l JOIN link_stats s ON s.link_id = l.id '
      'ORDER BY s.clicks DESC, l.id ASC LIMIT 100',
    );
  } catch (_) {
    return _dbError();
  }
  final items = <Map<String, Object?>>[
    for (final row in result)
      {
        'id': _intOf(row[0]),
        'code': _strOf(row[1]),
        'url': _strOf(row[2]),
        'clicks': _intOf(row[3]),
        'updated_at': _intOf(row[4]),
      },
  ];
  return _json(200, items);
}

Future<Response> batchWrite(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final int count;
  try {
    final body = await _readJson(req);
    if (body is! Map || body['count'] is! int) {
      return _badRequest();
    }
    count = body['count'] as int;
  } catch (_) {
    return _badRequest();
  }
  if (count < 1 || count > 100) {
    return _badRequest();
  }
  final sb = StringBuffer('INSERT INTO batch_items(n, payload) VALUES ');
  final args = <Object?>[];
  final types = <Type>[];
  for (var i = 0; i < count; i++) {
    if (i > 0) sb.write(',');
    sb.write('(\$${2 * i + 1},\$${2 * i + 2})');
    args.add(i);
    args.add('batch-$i-${'x' * 32}');
    types.add(Type.integer);
    types.add(Type.text);
  }
  try {
    await app.pg.execute(Sql(sb.toString(), types: types), parameters: args);
  } catch (_) {
    return _dbError();
  }
  return _raw(200, '{"ok":true,"rows":$count}');
}

Future<Response> queries(
  App app,
  Request req,
  Map<String, String> params,
) async {
  var count = 20;
  final q = req.url.queryParameters['count'];
  if (q != null && q.isNotEmpty) {
    final v = int.tryParse(q);
    if (v != null) count = v;
  }
  if (count < 1) count = 1;
  if (count > 100) count = 100;
  var sum = 0;
  try {
    // Sequential: postgres 3.x on a single Connection has no pgx.Batch
    // equivalent used here; result semantics identical to Go's batch.
    for (var i = 1; i <= count; i++) {
      final code = 'code-${i.toString().padLeft(4, '0')}';
      final result = await app.pg.execute(
        Sql('SELECT url FROM links WHERE code = \$1', types: const [Type.text]),
        parameters: [code],
      );
      if (result.isEmpty) {
        return _dbError();
      }
      sum += utf8.encode(_strOf(result.first[0])).length;
    }
  } catch (_) {
    return _dbError();
  }
  return _json(200, {'count': count, 'sum': sum});
}

class _Insufficient implements Exception {}

class _MissingAccount implements Exception {}

Future<Response> transfer(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final int from, to, amount;
  try {
    final body = await _readJson(req);
    if (body is! Map ||
        body['from'] is! int ||
        body['to'] is! int ||
        body['amount'] is! int) {
      return _badRequest();
    }
    from = body['from'] as int;
    to = body['to'] as int;
    amount = body['amount'] as int;
  } catch (_) {
    return _badRequest();
  }
  if (from < 1 || from > 10 || to < 1 || to > 10 || from == to || amount <= 0) {
    return _badRequest();
  }
  final aID = from < to ? from : to;
  final bID = from < to ? to : from;
  try {
    await app.pg.runTx((tx) async {
      Future<int> balanceOf(int id) async {
        final result = await tx.execute(
          Sql(
            'SELECT balance FROM accounts WHERE id = \$1 FOR UPDATE',
            types: const [Type.integer],
          ),
          parameters: [id],
        );
        if (result.isEmpty) throw _MissingAccount();
        return _intOf(result.first[0]);
      }

      final balA = await balanceOf(aID);
      final balB = await balanceOf(bID);
      final balFrom = from == aID ? balA : balB;
      if (balFrom < amount) throw _Insufficient();
      await tx.execute(
        Sql(
          'UPDATE accounts SET balance = balance - \$1 WHERE id = \$2',
          types: const [Type.bigInteger, Type.integer],
        ),
        parameters: [amount, from],
      );
      await tx.execute(
        Sql(
          'UPDATE accounts SET balance = balance + \$1 WHERE id = \$2',
          types: const [Type.bigInteger, Type.integer],
        ),
        parameters: [amount, to],
      );
    });
  } on _Insufficient {
    return _raw(400, '{"error":"insufficient"}');
  } on _MissingAccount {
    return _dbError();
  } catch (_) {
    return _dbError();
  }
  return _raw(200, '{"ok":true}');
}

String _htmlEscape(String s) => s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll("'", '&#39;')
    .replaceAll('"', '&#34;');

int _compareBytes(String a, String b) {
  final ab = utf8.encode(a);
  final bb = utf8.encode(b);
  final n = ab.length < bb.length ? ab.length : bb.length;
  for (var i = 0; i < n; i++) {
    if (ab[i] != bb[i]) return ab[i] - bb[i];
  }
  return ab.length - bb.length;
}

Future<Response> fortunes(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Result result;
  try {
    result = await app.pg.execute('SELECT id, message FROM fortunes');
  } catch (_) {
    return _dbError();
  }
  final items = <(int, String)>[
    (0, 'Additional fortune added at request time.'),
    for (final row in result) (_intOf(row[0]), _strOf(row[1])),
  ];
  items.sort((a, b) => _compareBytes(a.$2, b.$2));
  final b = StringBuffer(
    '<!DOCTYPE html><html><head><title>Fortunes</title></head><body>'
    '<table><tr><th>id</th><th>message</th></tr>',
  );
  for (final f in items) {
    b.write('<tr><td>${f.$1}</td><td>${_htmlEscape(f.$2)}</td></tr>');
  }
  b.write('</table></body></html>');
  return Response(
    200,
    body: b.toString(),
    headers: const {'content-type': 'text/html; charset=utf-8'},
  );
}
