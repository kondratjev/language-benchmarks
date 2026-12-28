import 'dart:io';
import 'dart:math';

import 'package:postgres/postgres.dart';
import 'package:redis/redis.dart';

class App {
  final Pool<dynamic> pg;
  final List<Command> _redisPool;
  int _rrr = 0;

  Command? get redis =>
      _redisPool.isEmpty ? null : _redisPool[_rrr++ % _redisPool.length];
  // Per-isolate nonce: counters (gen- codes, media keys) must not collide
  // across the 2 HTTP isolates sharing one PID.
  final int instanceNonce = Random.secure().nextInt(1 << 24);
  int linkCounter = 0;
  int uploadCounter = 0;
  int mediaCounter = 0;
  final List<List<File>> uploadFiles = [];
  final List<int> uploadFds = [];

  App(this.pg, this._redisPool);
}

Future<App> createApp() async {
  final dbUrl =
      Platform.environment['DATABASE_URL'] ??
      'postgres://bench:bench@bench-pg:5432/bench';
  final uri = Uri.parse(dbUrl);
  final userInfo = uri.userInfo.split(':');
  final endpoint = Endpoint(
    host: uri.host,
    port: uri.port > 0 ? uri.port : 5432,
    database: uri.path.length > 1 ? uri.path.substring(1) : 'bench',
    username: userInfo.isNotEmpty ? userInfo[0] : null,
    password: userInfo.length > 1 ? userInfo.sublist(1).join(':') : null,
  );
  // Bench PG has no TLS; sslmode param (if present) is honored as disable.
  final pg = Pool<dynamic>.withEndpoints([
    endpoint,
  ], settings: PoolSettings(sslMode: SslMode.disable, maxConnectionCount: 10));

  final redisUrl =
      Platform.environment['REDIS_URL'] ?? 'redis://bench-redis:6379';
  final ruri = Uri.parse(redisUrl);
  final redisPool = <Command>[];
  for (var i = 0; i < 10; i++) {
    try {
      redisPool.add(await RedisConnection().connect(ruri.host, ruri.port));
    } catch (_) {
      break;
    }
  }
  final app = App(pg, redisPool);
  final dir = Directory('/tmp/upload')..createSync(recursive: true);
  for (var slot = 0; slot < 2; slot++) {
    final files = <File>[];
    for (var k = 1; k <= 2; k++) {
      files.add(File('${dir.path}/$slot-file$k.bin'));
    }
    app.uploadFiles.add(files);
    app.uploadFds.add(-1);
  }
  return app;
}
