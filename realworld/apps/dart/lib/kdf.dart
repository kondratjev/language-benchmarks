import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:isolate';
import 'dart:math';
import 'dart:typed_data';

import 'package:argon2/argon2.dart';
import 'package:bcrypt/bcrypt.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

Response _json(int status, String body) =>
    Response(status, body: body, headers: {'content-type': 'application/json'});

Future<String?> _passwordFrom(Request req) async {
  String? pw;
  try {
    final decoded = jsonDecode(await req.readAsString());
    if (decoded is Map && decoded['password'] is String) {
      pw = decoded['password'] as String;
    }
  } catch (_) {
    return null;
  }
  return (pw == null || pw.isEmpty) ? null : pw;
}

// ---- worker isolate --------------------------------------------------------

bool _bcryptOk(String password) {
  try {
    final hash = BCrypt.hashpw(password, BCrypt.gensalt(logRounds: 10));
    return BCrypt.checkpw(password, hash);
  } catch (_) {
    return false;
  }
}

Uint8List _argon2Derive(String password, Uint8List salt) {
  final params = Argon2Parameters(
    Argon2Parameters.ARGON2_id,
    salt,
    iterations: 2,
    memory: 16384,
    lanes: 1,
  );
  final gen = Argon2BytesGenerator()..init(params);
  final out = Uint8List(32);
  gen.generateBytes(Uint8List.fromList(utf8.encode(password)), out);
  return out;
}

bool _argon2Ok(String password) {
  try {
    final salt = Uint8List.fromList(
      List<int>.generate(16, (_) => Random.secure().nextInt(256)),
    );
    final first = _argon2Derive(password, salt);
    final second = _argon2Derive(password, salt);
    var diff = 0;
    for (var i = 0; i < first.length; i++) {
      diff |= first[i] ^ second[i];
    }
    return diff == 0;
  } catch (_) {
    return false;
  }
}

void _kdfWorker(SendPort mainPort) {
  final port = ReceivePort();
  mainPort.send(port.sendPort);
  port.listen((message) {
    if (message is! List || message.length < 3) return;
    final id = message[0];
    final op = message[1];
    final password = message[2];
    var ok = false;
    try {
      ok = switch (op) {
        'bcrypt' => _bcryptOk(password as String),
        'argon2' => _argon2Ok(password as String),
        _ => false,
      };
    } catch (_) {
      ok = false;
    }
    mainPort.send([id, ok]);
  });
}

// ---- worker pool (8 isolates, FIFO queue) ----------------------------------

class _Job {
  _Job(this.id, this.op, this.password);
  final int id;
  final String op;
  final String password;
  final completer = Completer<bool>();
}

class _Worker {
  SendPort? port;
  bool busy = false;
}

class _KdfPool {
  // 4 per HTTP isolate x 2 isolates = 8 KDF slots per container, matching the
  // bench quota (8) of other stacks; 8 per isolate would double it to 16.
  static const size = 4;

  final _workers = <_Worker>[];
  final _queue = Queue<_Job>();
  final _pending = <int, (_Worker, _Job)>{};
  var _nextId = 0;
  var _started = false;

  void _ensureStarted() {
    if (_started) return;
    _started = true;
    final ready = ReceivePort();
    ready.listen(_onMessage);
    for (var i = 0; i < size; i++) {
      final worker = _Worker();
      _workers.add(worker);
      Isolate.spawn(_kdfWorker, ready.sendPort).then(
        (_) {},
        onError: (Object e, StackTrace s) {
          _workers.remove(worker);
          _pump();
          if (_workers.isEmpty) {
            while (_queue.isNotEmpty) {
              _queue.removeFirst().completer.complete(false);
            }
          }
        },
      );
    }
  }

  void _onMessage(dynamic message) {
    if (message is SendPort) {
      // Registration: first idle worker awaiting a port gets it.
      for (final w in _workers) {
        if (w.port == null && !w.busy) {
          w.port = message;
          break;
        }
      }
      _pump();
      return;
    }
    if (message is List && message.length >= 2) {
      final entry = _pending.remove(message[0]);
      if (entry == null) return;
      final (worker, job) = entry;
      worker.busy = false;
      job.completer.complete(message[1] == true);
      _pump();
    }
  }

  void _pump() {
    while (_queue.isNotEmpty) {
      _Worker? idle;
      for (final w in _workers) {
        if (w.port != null && !w.busy) {
          idle = w;
          break;
        }
      }
      if (idle == null) return;
      final job = _queue.removeFirst();
      idle.busy = true;
      _pending[job.id] = (idle, job);
      idle.port!.send([job.id, job.op, job.password]);
    }
  }

  Future<bool> submit(String op, String password) {
    _ensureStarted();
    final job = _Job(_nextId++, op, password);
    _queue.add(job);
    _pump();
    return job.completer.future;
  }
}

final _pool = _KdfPool();

/// Submit a KDF job ('bcrypt' | 'argon2') to the worker pool.
/// Exposed for tests/harnesses; handlers use it too.
Future<bool> kdfSubmit(String op, String password) =>
    _pool.submit(op, password);

// ---- handlers --------------------------------------------------------------

Future<Response> handlePassword(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final password = await _passwordFrom(req);
  if (password == null) return _json(400, '{"error":"bad request"}');
  final ok = await _pool.submit('bcrypt', password);
  if (!ok) return _json(500, '{"error":"verify error"}');
  return _json(200, '{"ok":true}');
}

Future<Response> handleArgon2(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final password = await _passwordFrom(req);
  if (password == null) return _json(400, '{"error":"bad request"}');
  final ok = await _pool.submit('argon2', password);
  if (!ok) return _json(500, '{"error":"verify error"}');
  return _json(200, '{"ok":true}');
}
