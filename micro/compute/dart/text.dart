import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:json_schema/json_schema.dart';
import 'package:msgpack_dart/msgpack_dart.dart' as msgpack;

const int _jsonIters = 100_000;
const int _regexIters = 100_000;
const int _msgpackIters = 200_000;
const int _base64Bytes = 65536;
const int _base64Iters = 200;
const int _htmlBytes = 65536;
const int _htmlIters = 1000;
const int _urlIters = 2000;

const _mpPayload = <String, Object>{
  'id': 12345,
  'name': 'benchmark-user',
  'active': true,
  'score': 98.5,
  'tags': ['alpha', 'beta', 'gamma'],
  'meta': {
    'region': 'eu-west-1',
    'level': 7,
    'notes': ['one', 'two', 'three'],
  },
  'values': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};
const String _payload =
    '{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}';
final RegExp _regexPattern = RegExp(
  r'^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$',
);
const _regexInputs = [
  'alice@example.com',
  'bob.smith+tag@sub.example.co.uk',
  'not-an-email',
  'user@localhost',
  'USER@EXAMPLE.COM',
  'a@b.cd',
  'a@b.c',
  'first.last@domain.io',
  'first..last@domain.io',
  'user@domain..com',
  'user@-domain.com',
  'test_123@example.org',
  'test@sub-domain.example.com',
  ' space@example.com',
  'user@example.com ',
  'plainaddress',
];
const _htmlPattern = <int>[
  97,
  98,
  60,
  38,
  62,
  34,
  39,
  32,
  10,
  208,
  159,
  209,
  128,
  208,
  184,
  208,
  178,
  208,
  181,
  209,
  130,
  240,
  159,
  154,
  128,
  32,
  32,
  32,
  32,
  32,
  32,
  32,
];
const _bAmp = [38, 97, 109, 112, 59];
const _bLt = [38, 108, 116, 59];
const _bGt = [38, 103, 116, 59];
const _bQuot = [38, 113, 117, 111, 116, 59];
const _bApos = [38, 35, 51, 57, 59];
const _urlTargets = [
  'https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active',
  'https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=',
  'https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1',
  'https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory',
  'https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b',
  'https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1',
  'https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast',
  'https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore',
];
const _formBodies = [
  'page=2&limit=50&sort=clicks&filter=active',
  'q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=',
  'user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar',
  'from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory',
];
const String _jsonSchemaDoc =
    '{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*\$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}';

// Local copy of crypto.ts fnv1a (crypto.dart is owned by another agent).
int _fnv1a(Uint8List buf, int len) {
  var h = 2166136261;
  for (var i = 0; i < len; i++) {
    h ^= buf[i];
    h = (h * 16777619) & 0xFFFFFFFF;
  }
  return h;
}

int _byteLength(String s) => utf8.encode(s).length;

int regexBench() {
  var matches = 0;
  for (var i = 0; i < _regexIters; i++) {
    for (final s in _regexInputs) {
      if (_regexPattern.hasMatch(s)) matches++;
    }
  }
  return matches;
}

int jsonBench() {
  var acc = 0;
  for (var i = 0; i < _jsonIters; i++) {
    final v = jsonDecode(_payload) as Map<String, dynamic>;
    final s = jsonEncode(v);
    final level = (v['meta'] as Map<String, dynamic>)['level'] as int;
    acc += s.length + level;
  }
  return acc;
}

int msgpackBench() {
  final seed = msgpack.serialize(_mpPayload);
  var acc = 0;
  for (var i = 0; i < _msgpackIters; i++) {
    final v = msgpack.deserialize(seed) as Map<dynamic, dynamic>;
    final b = msgpack.serialize(v);
    var valuesSum = 0;
    for (final x in v['values'] as List<dynamic>) {
      valuesSum += (x as num).toInt();
    }
    final id = (v['id'] as num).toInt();
    final level = ((v['meta'] as Map<dynamic, dynamic>)['level'] as num)
        .toInt();
    acc += b.length + id + level + valuesSum;
  }
  return acc;
}

Future<String> ndjsonBench(String path) async {
  var matched = 0;
  var idSum = 0;
  var latSum = 0;
  final lines = File(path)
      .openRead()
      .transform(utf8.decoder)
      .transform(const LineSplitter());
  await for (final line in lines) {
    if (line.isEmpty) continue;
    final ev = jsonDecode(line) as Map<String, dynamic>;
    if (ev['ok'] == true && (ev['status'] as num) < 500) {
      matched++;
      idSum += (ev['id'] as num).toInt();
      latSum += ((ev['latency_ms'] as num) * 100).round();
    }
  }
  return '$matched:$idSum:$latSum';
}

int base64Bench() {
  final buf = Uint8List(_base64Bytes);
  for (var i = 0; i < _base64Bytes; i++) {
    buf[i] = (i * 31 + 7) & 0xFF;
  }
  var acc = 0;
  for (var it = 0; it < _base64Iters; it++) {
    final enc = base64Encode(buf);
    final dec = base64Decode(enc);
    if (dec.length != buf.length ||
        dec[0] != buf[0] ||
        dec[dec.length - 1] != buf[buf.length - 1]) {
      throw StateError('base64 failed');
    }
    acc +=
        enc.length +
        enc.codeUnitAt(0) +
        enc.codeUnitAt(enc.length - 1) +
        dec[0] +
        dec[dec.length - 1];
  }
  return acc;
}

int htmlBench() {
  final input = Uint8List(_htmlBytes);
  for (var i = 0; i < _htmlBytes; i++) {
    input[i] = _htmlPattern[i % 32];
  }
  final out = Uint8List(_htmlBytes * 2);
  var len = 0;
  for (var it = 0; it < _htmlIters; it++) {
    utf8.decode(input); // fatal UTF-8 validation, as TextDecoder({fatal:true})
    len = 0;
    for (var i = 0; i < input.length; i++) {
      final b = input[i];
      if (b == 38) {
        out.setAll(len, _bAmp);
        len += 5;
      } else if (b == 60) {
        out.setAll(len, _bLt);
        len += 4;
      } else if (b == 62) {
        out.setAll(len, _bGt);
        len += 4;
      } else if (b == 34) {
        out.setAll(len, _bQuot);
        len += 6;
      } else if (b == 39) {
        out.setAll(len, _bApos);
        len += 5;
      } else {
        out[len++] = b;
      }
    }
  }
  return _fnv1a(out, len);
}

int urlBench() {
  var acc = 0;
  for (var it = 0; it < _urlIters; it++) {
    for (final target in _urlTargets) {
      final u = Uri.parse(target);
      acc +=
          u.scheme.length +
          _byteLength(u.host) +
          (u.hasPort ? u.port : 0) +
          _byteLength(u.path);
      for (final e in u.queryParameters.entries) {
        acc += _byteLength(e.key) + _byteLength(e.value);
      }
    }
    for (final form in _formBodies) {
      for (final e in Uri.splitQueryString(form).entries) {
        acc += _byteLength(e.key) + _byteLength(e.value);
      }
    }
  }
  return acc;
}

int datetimeBench() {
  var acc = 0;
  for (var i = 0; i < 10000; i++) {
    final epoch = 1700000000 + i * 10007;
    final s =
        '${DateTime.fromMillisecondsSinceEpoch(epoch * 1000, isUtc: true).toIso8601String().substring(0, 19)}Z';
    acc += DateTime.parse(s).millisecondsSinceEpoch ~/ 1000;
  }
  return acc;
}

int jsonschemaBench() {
  final schema = JsonSchema.create(_jsonSchemaDoc);
  var valid = 0;
  for (var i = 0; i < 2000; i++) {
    var name = 'user-$i';
    var score = i % 101;
    List<String>? tags = ['t${i % 7}'];
    Map<String, Object> child = {'flag': i % 2 == 0};
    switch (i % 5) {
      case 1:
        score = 150;
      case 2:
        name = 'BAD NAME';
      case 3:
        tags = null;
      case 4:
        child = {'flag': 'yes'};
    }
    final doc = <String, Object>{'id': i, 'name': name, 'score': score};
    if (tags != null) doc['tags'] = tags;
    doc['child'] = child;
    if (schema.validate(doc).isValid) valid++;
  }
  return valid;
}
