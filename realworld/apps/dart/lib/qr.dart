import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

// QR Code v2-M (25x25, mask 0), 1-bit grayscale PNG. Faithful port of
// the Go implementation in realworld/apps/go/qr.go.

const qrPayload = 'https://example.com/bench';
const _qrPx = 396; // 33 modules * 12 px
const _qrRowBytes = (_qrPx + 7) ~/ 8;
const _qrStride = 1 + _qrRowBytes;
const _scale = 12;

int _gfMul(int x, int y) {
  var z = 0;
  for (var i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >> 7) * 0x11d);
    if (y & (1 << i) != 0) z ^= x;
  }
  return z & 0xff;
}

List<int> _qrDivisor() {
  final res = List<int>.filled(16, 0);
  res[15] = 1;
  var root = 1;
  for (var i = 0; i < 16; i++) {
    for (var j = 0; j < 16; j++) {
      res[j] = _gfMul(res[j], root);
      if (j + 1 < 16) res[j] ^= res[j + 1];
    }
    root = _gfMul(root, 2);
  }
  return res;
}

List<int> _qrRemainder(List<int> data, List<int> divisor) {
  final res = List<int>.filled(16, 0);
  for (final b in data) {
    final factor = b ^ res[0];
    for (var i = 0; i < 15; i++) {
      res[i] = res[i + 1];
    }
    res[15] = 0;
    for (var i = 0; i < 16; i++) {
      res[i] ^= _gfMul(divisor[i], factor);
    }
  }
  return res;
}

List<int> _qrCodewords(List<int> payload) {
  final bits = List<int>.filled(224, 0);
  var blen = 0;
  void appendBits(int v, int n) {
    for (var k = n - 1; k >= 0; k--) {
      bits[blen] = (v >> k) & 1;
      blen++;
    }
  }

  appendBits(0x4, 4);
  appendBits(payload.length, 8);
  for (final b in payload) {
    appendBits(b, 8);
  }
  for (var t = 0; t < 4 && blen < 224; t++) {
    bits[blen] = 0;
    blen++;
  }
  while (blen % 8 != 0) {
    bits[blen] = 0;
    blen++;
  }
  final dc = List<int>.filled(28, 0);
  final full = blen ~/ 8;
  for (var i = 0; i < full; i++) {
    var v = 0;
    for (var j = 0; j < 8; j++) {
      v = (v << 1) | bits[i * 8 + j];
    }
    dc[i] = v;
  }
  const pads = [0xec, 0x11];
  var k = 0;
  for (var pos = full; pos < 28; pos++, k++) {
    dc[pos] = pads[k % 2];
  }
  final out = List<int>.filled(44, 0);
  out.setRange(0, 28, dc);
  out.setRange(28, 44, _qrRemainder(dc, _qrDivisor()));
  return out;
}

class _QrBuilder {
  final modules = List.generate(25, (_) => List<bool>.filled(25, false));
  final isFunc = List.generate(25, (_) => List<bool>.filled(25, false));

  void setFunc(int x, int y, bool dark) {
    if (x < 0 || y < 0 || x >= 25 || y >= 25) return;
    modules[y][x] = dark;
    isFunc[y][x] = true;
  }

  void finder(int cx, int cy) {
    for (var dy = -4; dy <= 4; dy++) {
      for (var dx = -4; dx <= 4; dx++) {
        final dist = _abs(dx) > _abs(dy) ? _abs(dx) : _abs(dy);
        setFunc(cx + dx, cy + dy, dist != 2 && dist != 4);
      }
    }
  }

  void alignment(int cx, int cy) {
    for (var dy = -2; dy <= 2; dy++) {
      for (var dx = -2; dx <= 2; dx++) {
        final dist = _abs(dx) > _abs(dy) ? _abs(dx) : _abs(dy);
        setFunc(cx + dx, cy + dy, dist != 1);
      }
    }
  }

  void format(int mask) {
    var rem = mask;
    for (var k = 0; k < 10; k++) {
      rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    final bits = ((mask << 10) | rem) ^ 0x5412;
    bool bit(int i) => (bits >> i) & 1 != 0;
    for (var i = 0; i < 6; i++) {
      setFunc(8, i, bit(i));
    }
    setFunc(8, 7, bit(6));
    setFunc(8, 8, bit(7));
    setFunc(7, 8, bit(8));
    for (var i = 9; i < 15; i++) {
      setFunc(14 - i, 8, bit(i));
    }
    for (var i = 0; i < 8; i++) {
      setFunc(24 - i, 8, bit(i));
    }
    for (var i = 8; i < 15; i++) {
      setFunc(8, 25 - 15 + i, bit(i));
    }
    setFunc(8, 25 - 8, true);
  }
}

int _abs(int v) => v < 0 ? -v : v;

/// Builds the 25x25 module matrix (true = dark), same as Go buildQrMatrix.
List<List<bool>> buildQrMatrix(List<int> payload) {
  const n = 25;
  final q = _QrBuilder();
  for (var i = 0; i < n; i++) {
    final even = i % 2 == 0;
    q.setFunc(6, i, even);
    q.setFunc(i, 6, even);
  }
  q.finder(3, 3);
  q.finder(21, 3);
  q.finder(3, 21);
  q.alignment(18, 18);
  q.format(0);

  final cws = _qrCodewords(payload);
  final bitStream = List<int>.filled(352, 0);
  var bpos = 0;
  for (final b in cws) {
    for (var k = 7; k >= 0; k--) {
      bitStream[bpos] = (b >> k) & 1;
      bpos++;
    }
  }
  var idx = 0;
  var right = 24;
  while (right >= 1) {
    if (right == 6) right = 5;
    for (var vert = 0; vert < n; vert++) {
      for (var j = 0; j < 2; j++) {
        final x = right - j;
        final upward = ((right + 1) & 2) == 0;
        var y = vert;
        if (upward) y = n - 1 - vert;
        if (!q.isFunc[y][x] && idx < 352) {
          q.modules[y][x] = bitStream[idx] == 1;
          idx++;
        }
      }
    }
    right -= 2;
  }
  for (var y = 0; y < n; y++) {
    for (var x = 0; x < n; x++) {
      if (!q.isFunc[y][x] && (x + y) % 2 == 0) {
        q.modules[y][x] = !q.modules[y][x];
      }
    }
  }
  q.format(0);
  return q.modules;
}

// ---- PNG encoding --------------------------------------------------------

final _crcTable = () {
  final table = List<int>.filled(256, 0);
  for (var n = 0; n < 256; n++) {
    var c = n;
    for (var k = 0; k < 8; k++) {
      c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1;
    }
    table[n] = c;
  }
  return table;
}();

int _crc32(List<int> data) {
  var crc = 0xffffffff;
  for (final b in data) {
    crc = _crcTable[(crc ^ b) & 0xff] ^ (crc >> 8);
  }
  return (crc ^ 0xffffffff) & 0xffffffff;
}

Uint8List _pngChunk(String type, List<int> data) {
  final typeBytes = type.codeUnits;
  final out = BytesBuilder(copy: false);
  void putBE32(int v) {
    out.add([(v >> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
  }

  putBE32(data.length);
  out.add(typeBytes);
  out.add(data);
  putBE32(_crc32([...typeBytes, ...data]));
  return out.toBytes();
}

Uint8List _buildQrPng() {
  final bmp = buildQrMatrix(qrPayload.codeUnits);
  final raw = Uint8List(_qrStride * _qrPx);
  final tail = _qrRowBytes * 8 - _qrPx;
  final white = Uint8List(_qrRowBytes)..fillRange(0, _qrRowBytes, 0xff);
  white[_qrRowBytes - 1] = (0xff << tail) & 0xff;
  final row = Uint8List(_qrRowBytes);
  for (var mr = 0; mr < 33; mr++) {
    row.setAll(0, white);
    final mi = mr - 4;
    if (mi >= 0 && mi < 25) {
      for (var mx = 0; mx < 25; mx++) {
        if (bmp[mi][mx]) {
          final base = (mx + 4) * _scale;
          for (var x = base; x < base + _scale; x++) {
            row[x >> 3] &= ~(0x80 >> (x & 7)) & 0xff;
          }
        }
      }
    }
    for (var dy = 0; dy < _scale; dy++) {
      final off = (mr * _scale + dy) * _qrStride;
      raw[off] = 0;
      raw.setAll(off + 1, row);
    }
  }

  final ihdr = _pngChunk('IHDR', const [
    0,
    0,
    1,
    0x8c,
    0,
    0,
    1,
    0x8c,
    1,
    0,
    0,
    0,
    0,
  ]);
  final idat = _pngChunk('IDAT', ZLibEncoder().encodeBytes(raw, level: 1));
  final iend = _pngChunk('IEND', const []);
  final out = BytesBuilder(copy: false)
    ..add(const [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ..add(ihdr)
    ..add(idat)
    ..add(iend);
  return out.toBytes();
}

Uint8List? _pngCache;

Future<Response> handleQr(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final png = _pngCache ??= _buildQrPng();
  return Response(
    200,
    body: png,
    headers: {'content-type': 'image/png', 'content-length': '${png.length}'},
  );
}
