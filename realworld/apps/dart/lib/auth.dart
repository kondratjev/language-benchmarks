import 'dart:convert';

import 'package:dart_jsonwebtoken/dart_jsonwebtoken.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

const _jsonHeaders = {'content-type': 'application/json'};

// Mirrors Go auth.go: package-level constant, not an env var.
const _jwtSecret = 'realworld-secret-2026-32-bytes-key';
// Go: ExpiresAt = time.Unix(4102444800, 0) (2100-01-01T00:00:00Z).
const _exp = 4102444800;

final _secretKey = SecretKey(_jwtSecret);

Response _unauthorized() =>
    Response(401, body: '{"error":"unauthorized"}', headers: _jsonHeaders);

Future<Response> authToken(
  App app,
  Request req,
  Map<String, String> params,
) async {
  try {
    // sign() appends iat after the payload claims.
    final token = JWT({'sub': 'bench', 'exp': _exp}).sign(_secretKey);
    return Response.ok(
      '${jsonEncode({'token': token})}\n',
      headers: _jsonHeaders,
    );
  } catch (_) {
    return Response(500, body: '{"error":"jwt error"}', headers: _jsonHeaders);
  }
}

Future<Response> authVerify(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final auth = req.headers['authorization'] ?? '';
  if (!auth.startsWith('Bearer ')) return _unauthorized();
  final token = auth.substring('Bearer '.length);

  try {
    final jwt = JWT.verify(token, _secretKey);
    final sub = jwt.payload['sub'];
    if (sub == null) return _unauthorized();
    final subject = sub.toString();
    if (subject.isEmpty) return _unauthorized();

    return Response.ok(
      '${jsonEncode({'ok': true, 'sub': subject})}\n',
      headers: _jsonHeaders,
    );
  } catch (_) {
    return _unauthorized();
  }
}
