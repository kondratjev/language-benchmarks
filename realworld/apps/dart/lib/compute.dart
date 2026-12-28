import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:archive/archive.dart' hide Sha256;
import 'package:cryptography/cryptography.dart';
import 'package:http/http.dart' as http;
import 'package:shelf/shelf.dart';

import 'app.dart';

const _jsonHeaders = {'content-type': 'application/json'};

Response _json(Object? value) =>
    Response.ok('${jsonEncode(value)}\n', headers: _jsonHeaders);

Response _raw(int status, String body) =>
    Response(status, body: body, headers: _jsonHeaders);

// Reads the request body capped at [limit] bytes, like Go's LimitReader.
Future<Uint8List> _readBody(Request req, int limit) async {
  final bytes = await req.read().fold<BytesBuilder>(
    BytesBuilder(copy: false),
    (b, chunk) => b..add(chunk),
  );
  final all = bytes.takeBytes();
  return all.length <= limit ? all : Uint8List.sublistView(all, 0, limit);
}

Future<Response> hashBody(
  App app,
  Request req,
  Map<String, String> params,
) async {
  Uint8List body;
  try {
    body = await _readBody(req, 8 << 20);
  } catch (_) {
    return _raw(400, '{"error":"bad request"}');
  }
  final digest = await Sha256().hash(body);
  return _json({
    'sha256': digest.bytes
        .map((b) => b.toRadixString(16).padLeft(2, '0'))
        .join(),
    'bytes': body.length,
  });
}

Future<Response> parseItems(
  App app,
  Request req,
  Map<String, String> params,
) async {
  Uint8List body;
  try {
    body = await _readBody(req, 4 << 20);
  } catch (_) {
    return _raw(400, '{"error":"bad request"}');
  }
  Object? decoded;
  try {
    decoded = jsonDecode(utf8.decode(body));
  } catch (_) {
    return _raw(400, '{"error":"bad request"}');
  }
  if (decoded is! List) return _raw(400, '{"error":"bad request"}');
  var sum = 0;
  for (final it in decoded) {
    if (it is! Map) return _raw(400, '{"error":"bad request"}');
    final v = it['value'];
    if (v is num) sum += v.toInt();
  }
  return _json({'count': decoded.length, 'sum': sum});
}

Future<Response> largeJson(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final buf = StringBuffer('[');
  for (var i = 0; i < 2000; i++) {
    if (i > 0) buf.write(',');
    buf.write(
      '{"id":$i,"name":"user-$i","email":"user-$i@example.com",'
      '"active":${i % 2 == 0},"score":${(i * 37) % 1000}}',
    );
  }
  buf.write(']\n');
  final bytes = utf8.encode(buf.toString());

  if ((req.headers['accept-encoding'] ?? '').contains('gzip')) {
    final compressed = GZipEncoder().encodeBytes(bytes, level: 6);
    return Response.ok(
      compressed,
      headers: {
        ..._jsonHeaders,
        'content-encoding': 'gzip',
        'content-length': '${compressed.length}',
      },
    );
  }
  return Response.ok(bytes, headers: _jsonHeaders);
}

void _writeNested(StringBuffer buf, int depth, int acc) {
  buf.write('{"v":${depth * 1000 + acc}');
  if (depth < 6) {
    buf.write(',"c":[');
    for (var i = 0; i < 4; i++) {
      if (i > 0) buf.write(',');
      _writeNested(buf, depth + 1, acc * 4 + i);
    }
    buf.write(']');
  }
  buf.write('}');
}

Future<Response> nested(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final buf = StringBuffer();
  _writeNested(buf, 0, 0);
  return Response.ok('$buf\n', headers: _jsonHeaders);
}

final _slowClient = http.Client();

Future<int> _slowValue(String base, String name) async {
  final resp = await _slowClient.get(Uri.parse('$base/$name'));
  final decoded = jsonDecode(resp.body);
  return (decoded as Map)['value'] as int;
}

Future<Response> aggregate(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final slowBase =
      Platform.environment['SLOW_BASE'] ?? 'http://bench-slow:9000';
  int sum;
  try {
    final values = await Future.wait([
      _slowValue(slowBase, 'a'),
      _slowValue(slowBase, 'b'),
      _slowValue(slowBase, 'c'),
    ]);
    sum = values.fold(0, (a, b) => a + b);
  } catch (_) {
    return _raw(502, '{"error":"upstream error"}');
  }
  return _json({'ok': true, 'sum': sum});
}

// Go media.go: one 64KiB chunk (byte i = i*31+7), written 16 times.
final _streamChunk = Uint8List.fromList(
  List<int>.generate(64 * 1024, (i) => (i * 31 + 7) & 0xff),
);

Future<Response> streamData(
  App app,
  Request req,
  Map<String, String> params,
) async {
  Stream<Uint8List> body() async* {
    for (var i = 0; i < 16; i++) {
      yield _streamChunk;
    }
  }

  return Response.ok(
    body(),
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': '${64 * 1024 * 16}',
    },
  );
}

Future<Response> delayHandler(
  App app,
  Request req,
  Map<String, String> params,
) async {
  var ms = int.tryParse(req.url.queryParameters['ms'] ?? '') ?? 10;
  if (ms < 0) ms = 0;
  if (ms > 1000) ms = 1000;
  await Future<void>.delayed(Duration(milliseconds: ms));
  return _json({'ms': ms});
}
