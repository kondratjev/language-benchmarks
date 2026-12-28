import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'compression.dart';
import 'crypto.dart';
import 'math.dart';
import 'runtime.dart';
import 'text.dart';

void report(String name, double ms, Object checksum, [int? size]) {
  final row = <String, Object>{
    'bench': name,
    'ms': double.parse(ms.toStringAsFixed(3)),
    'checksum': checksum.toString(),
  };
  if (size != null) row['size'] = size;
  stdout.writeln(jsonEncode(row));
}

Future<void> main(List<String> args) async {
  final only = (Platform.environment['MICRO_ONLY'] ?? '')
      .split(',')
      .where((s) => s.isNotEmpty)
      .toSet();
  bool want(String name) => only.isEmpty || only.contains(name);

  double elapsed(Stopwatch sw) => sw.elapsedMicroseconds / 1000.0;

  if (want('fib')) {
    final sw = Stopwatch()..start();
    final r = fib(fibN);
    report('fib', elapsed(sw), r);
  }
  if (want('sieve')) {
    final sw = Stopwatch()..start();
    final r = sieve(sieveN);
    report('sieve', elapsed(sw), r);
  }
  if (want('hash') || want('sha256')) {
    final buf = Uint8List(hashBytes);
    for (var i = 0; i < hashBytes; i++) {
      buf[i] = (i * 31 + 7) & 0xff;
    }
    if (want('hash')) {
      final sw = Stopwatch()..start();
      final r = fnv1a(buf, hashPasses);
      report('hash', elapsed(sw), r);
    }
    if (want('sha256')) {
      final sw = Stopwatch()..start();
      final r = sha256Bench(buf);
      report('sha256', elapsed(sw), r);
    }
  }
  if (want('gzip')) {
    final input = Uint8List(gzipBytes);
    for (var i = 0; i < gzipBytes; i++) {
      input[i] = gzipPattern.codeUnitAt(i % gzipPattern.length);
    }
    final sw = Stopwatch()..start();
    final (r, size, out) = gzipBench(input);
    report('gzip', elapsed(sw), '${fnv1a(out, 1)}:$r', size);
  }
  if (want('brotli')) {
    final input = Uint8List(gzipBytes);
    for (var i = 0; i < gzipBytes; i++) {
      input[i] = gzipPattern.codeUnitAt(i % gzipPattern.length);
    }
    final sw = Stopwatch()..start();
    final (r, size, out) = brotliBench(input);
    report('brotli', elapsed(sw), '${fnv1a(out, 1)}:$r', size);
  }
  if (want('regex')) {
    final sw = Stopwatch()..start();
    final r = regexBench();
    report('regex', elapsed(sw), r);
  }
  if (want('sort')) {
    final sw = Stopwatch()..start();
    final r = sortBench();
    report('sort', elapsed(sw), r);
  }
  if (want('alloc')) {
    final sw = Stopwatch()..start();
    final r = allocBench();
    report('alloc', elapsed(sw), r);
  }
  if (want('json')) {
    final sw = Stopwatch()..start();
    final r = jsonBench();
    report('json', elapsed(sw), r);
  }
  if (want('msgpack')) {
    final sw = Stopwatch()..start();
    final r = msgpackBench();
    report('msgpack', elapsed(sw), r);
  }
  if (want('dot')) {
    final sw = Stopwatch()..start();
    final r = dotBench();
    report('dot', elapsed(sw), r);
  }
  if (want('lru')) {
    final sw = Stopwatch()..start();
    final r = lruBench();
    report('lru', elapsed(sw), r);
  }
  if (want('ed25519')) {
    final (cs, ms) = await ed25519Bench();
    report('ed25519', ms, cs);
  }
  if (want('base64')) {
    final sw = Stopwatch()..start();
    final r = base64Bench();
    report('base64', elapsed(sw), r);
  }
  if (want('html')) {
    final sw = Stopwatch()..start();
    final r = htmlBench();
    report('html', elapsed(sw), r);
  }
  if (want('hmac')) {
    final (cs, ms) = hmacBench();
    report('hmac', ms, cs);
  }
  if (want('matmul')) {
    final sw = Stopwatch()..start();
    final r = matmulBench();
    report('matmul', elapsed(sw), r);
  }
  if (want('aesgcm')) {
    final (cs, ms) = await aesGcmBench();
    report('aesgcm', ms, cs);
  }
  if (want('url')) {
    final sw = Stopwatch()..start();
    final r = urlBench();
    report('url', elapsed(sw), r);
  }
  if (want('datetime')) {
    final sw = Stopwatch()..start();
    final r = datetimeBench();
    report('datetime', elapsed(sw), r);
  }
  if (want('bigint')) {
    final sw = Stopwatch()..start();
    final r = bigintBench();
    report('bigint', elapsed(sw), r);
  }
  if (want('jsonschema')) {
    final sw = Stopwatch()..start();
    final r = jsonschemaBench();
    report('jsonschema', elapsed(sw), r);
  }
  if (want('ndjson')) {
    final path = args.isNotEmpty ? args[0] : 'data/events.ndjson';
    final sw = Stopwatch()..start();
    final r = await ndjsonBench(path);
    report('ndjson', elapsed(sw), r);
  }
  if (want('spawn')) {
    final sw = Stopwatch()..start();
    final r = await spawnBench();
    report('spawn', elapsed(sw), r);
  }
}
