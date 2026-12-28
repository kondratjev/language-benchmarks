import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:redis/redis.dart';
import 'package:shelf/shelf.dart';
import 'package:shelf_web_socket/shelf_web_socket.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import 'app.dart';

// GET /ws — send {"tick":N} every 250ms until close, mirroring Go wsEvents.
Future<Response> wsTicks(
  App app,
  Request req,
  Map<String, String> params,
) async {
  return webSocketHandler((channel, _) {
    var closed = false;
    // Discard incoming messages; stream end/error marks peer disconnect
    // (Go instead relies on the next write failing / request context).
    final sub = channel.stream.listen(
      (_) {},
      onError: (_, _) => closed = true,
      onDone: () => closed = true,
    );
    () async {
      try {
        for (var tick = 0; !closed; tick++) {
          channel.sink.add('{"tick":$tick}');
          await Future<void>.delayed(const Duration(milliseconds: 250));
        }
      } catch (_) {
        // Sink closed/errored: peer gone.
      } finally {
        await sub.cancel();
        try {
          await channel.sink.close();
        } catch (_) {}
      }
    }();
  })(req);
}

// Per-isolate registry, mirroring Go's bcastConns map. Two HTTP isolates
// share port 8000, so delivery crosses isolates via Redis pub/sub bridge
// (same approach as the 2-process stacks); envelope prefix = isolate id.
final Set<WebSocketChannel> _broadcastChannels = {};
final String _isolateId = Random.secure().nextInt(1 << 32).toRadixString(16);
const String _bcastChannel = 'bench:ws-broadcast';
bool _bridgeStarted = false;

void _deliverLocal(Object message) {
  for (final peer in _broadcastChannels.toList()) {
    try {
      peer.sink.add(message);
    } catch (_) {
      _broadcastChannels.remove(peer);
    }
  }
}

void _ensureBridge(App app) {
  if (_bridgeStarted) return;
  _bridgeStarted = true;
  () async {
    try {
      final redisUrl =
          Platform.environment['REDIS_URL'] ?? 'redis://bench-redis:6379';
      final uri = Uri.parse(redisUrl);
      final pubsub = PubSub(
        await RedisConnection().connect(uri.host, uri.port),
      );
      pubsub.subscribe([_bcastChannel]);
      pubsub.getStream().listen((data) {
        if (data is List && data.length >= 3 && data[0] == 'message') {
          final payload = data[2].toString();
          final sep = payload.indexOf('\n');
          if (sep < 0 || payload.substring(0, sep) == _isolateId) return;
          _deliverLocal(payload.substring(sep + 1));
        }
      });
    } catch (_) {
      // No Redis bridge: broadcasts stay within this isolate.
    }
  }();
}

// GET /ws-broadcast — forward every text message verbatim to ALL
// registered connections including the sender, mirroring Go wsBroadcast.
Future<Response> wsBroadcast(
  App app,
  Request req,
  Map<String, String> params,
) async {
  _ensureBridge(app);
  return webSocketHandler((channel, _) {
    _broadcastChannels.add(channel);
    channel.stream.listen(
      (message) {
        _deliverLocal(message);
        final redis = app.redis;
        if (redis != null) {
          unawaited(
            redis
                .send_object([
                  'PUBLISH',
                  _bcastChannel,
                  '$_isolateId\n$message',
                ])
                .catchError((_) => null),
          );
        }
      },
      onError: (_, _) => _broadcastChannels.remove(channel),
      onDone: () => _broadcastChannels.remove(channel),
    );
  })(req);
}
