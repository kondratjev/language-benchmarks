import 'dart:typed_data';

const int fibN = 38;
const int sieveN = 50_000_000;
const int FIB_N = fibN;
const int SIEVE_N = sieveN;
const int _dotN = 4_000_000;
const int _lruCap = 4096;
const int _lruOps = 500_000;
const int _lruKeys = 100_000;
const int _mmN = 120;
const int _mmIters = 3;

int fib(int n) {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}

int sieve(int n) {
  final composite = Uint8List(n);
  var count = 0;
  for (var i = 2; i < n; i++) {
    if (composite[i] == 0) {
      count++;
      if (i * i < n) {
        for (var j = i * i; j < n; j += i) {
          composite[j] = 1;
        }
      }
    }
  }
  return count;
}

int dotBench() {
  final a = Float64List(_dotN);
  final b = Float64List(_dotN);
  for (var i = 0; i < _dotN; i++) {
    a[i] = (i % 1024) * 0.5;
    b[i] = ((i * 31 + 7) % 1024) * 0.25;
  }
  // 5 reps of timed loop; checksum from a single dot product (same each rep)
  var sum = 0.0;
  for (var rep = 0; rep < 5; rep++) {
    sum = 0;
    for (var i = 0; i < _dotN; i++) {
      sum += a[i] * b[i];
    }
  }
  return (sum * 8).round();
}

int lruBench() {
  // Dart LinkedHashMap preserves insertion order, mirroring JS Map.
  final cache = <int, int>{};
  var acc = 0;
  var x = 2463534242;
  for (var op = 0; op < _lruOps; op++) {
    x = (x ^ (x << 13)) & 0xFFFFFFFF;
    x = (x ^ (x >> 17)) & 0xFFFFFFFF;
    x = (x ^ (x << 5)) & 0xFFFFFFFF;
    final key = x % _lruKeys;
    final v = cache[key];
    if (v != null) {
      acc += v;
      cache.remove(key);
      cache[key] = v;
    } else {
      final val = (op * 31 + 7) % 1000;
      cache[key] = val;
      if (cache.length > _lruCap) {
        final oldest = cache.keys.first;
        final ev = cache[oldest]!;
        cache.remove(oldest);
        acc += ev;
      }
    }
  }
  return acc;
}

int matmulBench() {
  const n = _mmN;
  final a = Float64List(n * n);
  final b = Float64List(n * n);
  final c = Float64List(n * n);
  for (var i = 0; i < n; i++) {
    for (var j = 0; j < n; j++) {
      a[i * n + j] = ((i * 31 + j * 17) % 1000) / 1000;
      b[i * n + j] = ((i * 13 + j * 29) % 1000) / 1000;
    }
  }
  var total = 0.0;
  for (var it = 0; it < _mmIters; it++) {
    total = 0;
    for (var i = 0; i < n; i++) {
      final io = i * n;
      for (var j = 0; j < n; j++) {
        var s = 0.0;
        for (var k = 0; k < n; k++) {
          s += a[io + k] * b[k * n + j];
        }
        c[io + j] = s;
        total += s;
      }
    }
  }
  return (total * 1000).round();
}

int bigintBench() {
  var acc = BigInt.one;
  for (var i = 2; i <= 2000; i++) {
    acc *= BigInt.from(i);
  }
  return (acc % BigInt.from(1000000007)).toInt();
}
