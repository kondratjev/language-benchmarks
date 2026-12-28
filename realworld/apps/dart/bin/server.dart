import 'dart:async';
import 'dart:io';
import 'dart:isolate';

import 'package:shelf/shelf.dart';
import 'package:shelf/shelf_io.dart' as shelf_io;
import 'package:shelf_router/shelf_router.dart';

import '../lib/app.dart';
import '../lib/grpc_server.dart';
import '../lib/handlers.dart';
import '../lib/media.dart';

Future<void> _httpWorker(SendPort _) async {
  final app = await createApp();
  final router = Router();

  router.get(
    '/health',
    (Request req) => Response.ok(
      '{"ok":true}',
      headers: {'content-type': 'application/json'},
    ),
  );

  registerRoutes(router, app);

  ensureStaticFile();
  await shelf_io.serve(
    router.call,
    InternetAddress.anyIPv4,
    8000,
    shared: true,
  );
}

Future<void> main() async {
  // 2 HTTP isolates on shared port 8000 (SO_REUSEPORT-style), 1 isolate for gRPC.
  final readyPort = ReceivePort();
  for (var i = 0; i < 2; i++) {
    unawaited(Isolate.spawn(_httpWorker, readyPort.sendPort));
  }
  unawaited(startGrpcServer());
  stdout.writeln('dart listening on 8000 (2 http isolates), grpc 8001');
  await Completer<void>().future;
}
