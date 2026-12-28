import 'dart:typed_data';

const _sortN = 2000000;
const _allocN = 500000;
const _spawnN = 100000;

int sortBench() {
  final arr = Uint32List(_sortN);
  var x = 2463534242;
  for (var i = 0; i < _sortN; i++) {
    x ^= (x << 13) & 0xffffffff;
    x ^= x >> 17;
    x ^= (x << 5) & 0xffffffff;
    x &= 0xffffffff;
    arr[i] = x;
  }
  arr.sort();
  var sum = 0;
  for (final v in arr) {
    sum += v;
  }
  return sum;
}

class _AllocRec {
  const _AllocRec(this.id, this.v);
  final int id;
  final int v;
}

int allocBench() {
  // 10 reps of build+sum; same total each rep (checksum unchanged).
  var total = 0;
  for (var rep = 0; rep < 10; rep++) {
    final recs = <_AllocRec>[];
    for (var i = 0; i < _allocN; i++) {
      recs.add(_AllocRec(i, (i * 17) % 1000));
    }
    total = 0;
    for (final r in recs) {
      if (r.id % 2 == 0) total += r.v;
    }
  }
  return total;
}

Future<int> spawnBench() async {
  final tasks = List<Future<int>>.generate(
    _spawnN,
    (i) => Future<int>.microtask(() => (i * 31 + 7) % 1000),
  );
  var total = 0;
  for (final v in await Future.wait(tasks)) {
    total += v;
  }
  return total;
}
