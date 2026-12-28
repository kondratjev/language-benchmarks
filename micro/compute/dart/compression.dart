import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:brotli/brotli.dart';

const gzipBytes = 65536;
const _gzipIters = 200;
const _brotliIters = 200;
const gzipPattern = 'the quick brown fox jumps over the lazy dog 0123456789\n';

(int, int, Uint8List) gzipBench(Uint8List input) {
  const encoder = GZipEncoder();
  const decoder = GZipDecoder();
  var acc = 0;
  var size = 0;
  var out = Uint8List(0);
  for (var i = 0; i < _gzipIters; i++) {
    final compressed = encoder.encodeBytes(input, level: 6);
    out = decoder.decodeBytes(compressed);
    acc += out.length;
    size = compressed.length;
  }
  return (acc, size, out);
}

(int, int, Uint8List) brotliBench(Uint8List input) {
  const codec = BrotliCodec(
    quality: 4,
    windowBits: 22,
    mode: BrotliEncoderMode.generic,
  );
  var acc = 0;
  var size = 0;
  var out = Uint8List(0);
  for (var i = 0; i < _brotliIters; i++) {
    final compressed = codec.encode(input);
    out = codec.decode(compressed);
    acc += out.length;
    size = compressed.length;
  }
  return (acc, size, out);
}
