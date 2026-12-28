import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:cryptography/cryptography.dart' hide Hmac;

const hashBytes = 64 * 1024 * 1024;
const hashPasses = 4;
const _edIters = 10000;
const _hmacIters = 20000;
const _hmacMsgBytes = 4096;
const _aesIters = 20000;
const _aesMsgBytes = 4096;

int fnv1a(Uint8List buf, int passes) {
  var h = 2166136261;
  for (var p = 0; p < passes; p++) {
    for (final b in buf) {
      h ^= b;
      h = (h * 16777619) & 0xffffffff;
    }
  }
  return h;
}

String sha256Bench(Uint8List input) => sha256.convert(input).toString();

/// Async because package:cryptography's Ed25519 API is Future-based
/// (pointycastle has no Ed25519 signer).
Future<(String, double)> ed25519Bench() async {
  final seed = Uint8List.fromList(List.generate(32, (i) => i));
  final msg = Uint8List.fromList(List.generate(64, (i) => (i * 7 + 3) & 0xff));
  final algorithm = Ed25519();
  final keyPair = await algorithm.newKeyPairFromSeed(seed);
  final sw = Stopwatch()..start();
  List<int> sig = const [];
  for (var i = 0; i < _edIters; i++) {
    final signature = await algorithm.sign(msg, keyPair: keyPair);
    if (!await algorithm.verify(msg, signature: signature)) {
      throw StateError('verify failed');
    }
    sig = signature.bytes;
  }
  final ms = sw.elapsedMicroseconds / 1000.0;
  final checksum = (sig[0] << 24) | (sig[1] << 16) | (sig[2] << 8) | sig[3];
  return (checksum.toString(), ms);
}

(String, double) hmacBench() {
  final key = Uint8List.fromList(List.generate(32, (i) => (i * 7 + 3) & 0xff));
  final msg = Uint8List.fromList(
    List.generate(_hmacMsgBytes, (i) => (i * 31 + 7) & 0xff),
  );
  final hmac = Hmac(sha256, key);
  var digest = '';
  final sw = Stopwatch()..start();
  for (var it = 0; it < _hmacIters; it++) {
    digest = hmac.convert(msg).toString();
  }
  return (digest, sw.elapsedMicroseconds / 1000.0);
}

Future<(String, double)> aesGcmBench() async {
  final key = Uint8List.fromList(List.generate(32, (i) => (i * 7 + 3) & 0xff));
  final nonce = Uint8List.fromList(
    List.generate(12, (i) => (i * 3 + 11) & 0xff),
  );
  final msg = Uint8List.fromList(
    List.generate(_aesMsgBytes, (i) => (i * 31 + 7) & 0xff),
  );
  final aad = Uint8List.fromList('bench-aad-000001'.codeUnits);
  final algorithm = AesGcm.with256bits();
  final secretKey = SecretKey(key);
  var tag = const <int>[];
  final sw = Stopwatch()..start();
  for (var it = 0; it < _aesIters; it++) {
    // Last 4 nonce bytes = big-endian iteration counter (bun/Python logic).
    nonce[8] = (it >> 24) & 0xff;
    nonce[9] = (it >> 16) & 0xff;
    nonce[10] = (it >> 8) & 0xff;
    nonce[11] = it & 0xff;
    final box = await algorithm.encrypt(
      msg,
      secretKey: secretKey,
      nonce: nonce,
      aad: aad,
    );
    tag = box.mac.bytes;
    final pt = await algorithm.decrypt(box, secretKey: secretKey, aad: aad);
    if (pt.length != msg.length ||
        pt[0] != msg[0] ||
        pt[pt.length - 1] != msg[msg.length - 1]) {
      throw StateError('aes failed');
    }
  }
  final hex = tag.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return (hex, sw.elapsedMicroseconds / 1000.0);
}
