import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:aws_client/s3.dart';
import 'package:shelf/shelf.dart';
import 'package:shelf_multipart/shelf_multipart.dart';

import 'app.dart';

Response _json(int status, String body) =>
    Response(status, body: body, headers: {'content-type': 'application/json'});

Response _badRequest() => _json(400, '{"error":"bad request"}');

// Multipart parsing: package:shelf_multipart (streaming parts).

// ---- upload --------------------------------------------------------------

final _uploadHandles = <String, RandomAccessFile>{};
final _uploadLocks = <String, Future<void>>{};

Future<void> _writeAtZero(File file, Uint8List data) async {
  final key = file.path;
  final prev = _uploadLocks[key] ?? Future<void>.value();
  final gate = Completer<void>();
  _uploadLocks[key] = prev.then((_) => gate.future);
  await prev;
  try {
    var raf = _uploadHandles[key];
    raf ??= _uploadHandles[key] = await file.open(mode: FileMode.write);
    await raf.setPosition(0);
    await raf.writeFrom(data);
    await raf.truncate(data.length);
  } finally {
    gate.complete();
  }
}

Future<Response> handleUpload(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final form = req.formData();
  if (form == null) return _badRequest();
  final slots = app.uploadFiles.isEmpty ? 2 : app.uploadFiles.length;
  final slot = (app.uploadCounter++) % slots;
  var fileIndex = 0;
  var totalBytes = 0;
  try {
    await for (final data in form.formData) {
      final filename = data.filename;
      if (filename != null && filename.isNotEmpty) {
        final bytes = await data.part.readBytes();
        if (fileIndex < 2 && slot < app.uploadFiles.length) {
          try {
            await _writeAtZero(app.uploadFiles[slot][fileIndex], bytes);
          } catch (_) {
            return _json(500, '{"error":"io error"}');
          }
        }
        fileIndex++;
        totalBytes += bytes.length;
      }
    }
  } catch (_) {
    return _badRequest();
  }
  if (fileIndex == 0) return _badRequest();
  return _json(200, '{"ok":true,"files":$fileIndex,"bytes":$totalBytes}');
}

// ---- S3 (package:aws_client, path-style to MinIO) ------------------------

typedef _S3Client = ({S3 api, String bucket});

_S3Client? _s3;

_S3Client _s3Client() {
  if (_s3 != null) return _s3!;
  String envOr(String key, String fallback) {
    final v = Platform.environment[key];
    return (v == null || v.isEmpty) ? fallback : v;
  }

  final api = S3(
    region: envOr('S3_REGION', 'us-east-1'),
    credentials: AwsClientCredentials(
      accessKey: envOr('S3_ACCESS_KEY', 'minioadmin'),
      secretKey: envOr('S3_SECRET_KEY', 'minioadmin'),
    ),
    endpointUrl: envOr('S3_ENDPOINT', 'http://bench-s3:9000'),
    forcePathStyle: true,
  );
  _s3 = (api: api, bucket: envOr('S3_BUCKET', 'bench'));
  return _s3!;
}

Future<Response> handleCreateMedia(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Uint8List body;
  try {
    final builder = BytesBuilder(copy: false);
    await for (final chunk in req.read()) {
      builder.add(chunk);
    }
    var bytes = builder.toBytes();
    const limit = 4 << 20;
    if (bytes.length > limit) bytes = bytes.sublist(0, limit);
    body = bytes;
  } catch (_) {
    return _badRequest();
  }
  final key = 'media-${pid}-${app.instanceNonce}-${++app.mediaCounter}.bin';
  try {
    final s3 = _s3Client();
    await s3.api.putObject(
      bucket: s3.bucket,
      key: key,
      body: AwsRequestBody.bytes(body),
    );
  } catch (_) {
    return _json(500, '{"error":"s3 error"}');
  }
  try {
    await app.pg.execute(
      r'INSERT INTO media(object_key, bytes) VALUES ($1, $2)',
      parameters: [key, body.length],
    );
  } catch (_) {
    return _json(500, '{"error":"db error"}');
  }
  return _json(200, '{"ok":true,"bytes":${body.length}}');
}

Future<Response> handleReadMedia(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Uint8List data;
  try {
    final s3 = _s3Client();
    final out = await s3.api.getObject(
      bucket: s3.bucket,
      key: 'media-fixture.bin',
    );
    final builder = BytesBuilder(copy: false);
    await for (final chunk in out.body!) {
      builder.add(chunk);
    }
    data = builder.toBytes();
  } catch (_) {
    return _json(500, '{"error":"s3 error"}');
  }
  return Response(
    200,
    body: data,
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': '${data.length}',
    },
  );
}

// ---- static file ---------------------------------------------------------

const _staticPath = '/tmp/static.bin';

/// Writes the 256 KiB static fixture if it is missing.
void ensureStaticFile() {
  final file = File(_staticPath);
  if (file.existsSync()) return;
  final buf = Uint8List(256 * 1024);
  for (var i = 0; i < buf.length; i++) {
    buf[i] = (i * 31 + 7) & 0xff;
  }
  file.parent.createSync(recursive: true);
  file.writeAsBytesSync(buf);
}

Future<Response> handleStaticFile(
  App app,
  Request req,
  Map<String, String> params,
) async {
  ensureStaticFile();
  final file = File(_staticPath);
  if (!file.existsSync()) {
    return _json(500, '{"error":"static unavailable"}');
  }
  return Response(
    200,
    body: file.openRead(),
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': '${file.lengthSync()}',
    },
  );
}
