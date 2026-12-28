import Crypto
import Foundation

let HASH_BYTES = 64 * 1024 * 1024
let HASH_PASSES = 4

private let edIters = 10_000
private let hmacIters = 20_000
private let hmacMsgBytes = 4096
private let aesIters = 20_000
private let aesMsgBytes = 4096

func fnv1a(_ buf: [UInt8], _ passes: Int) -> UInt32 {
    var h: UInt32 = 2166136261
    for _ in 0..<passes {
        for b in buf {
            h ^= UInt32(b)
            h &*= 16777619
        }
    }
    return h
}

private func hexString(_ bytes: some Sequence<UInt8>) -> String {
    bytes.map { String(format: "%02x", $0) }.joined()
}

func sha256Bench(_ input: [UInt8]) -> String {
    hexString(SHA256.hash(data: input))
}

func ed25519Bench() -> (String, Double) {
    let seed = (0..<32).map { UInt8($0) }
    let privateKey = try! Curve25519.Signing.PrivateKey(rawRepresentation: seed)
    let publicKey = privateKey.publicKey
    let msg = (0..<64).map { UInt8(($0 * 7 + 3) & 0xff) }
    let clock = ContinuousClock()
    let start = clock.now
    var sig = Data()
    for _ in 0..<edIters {
        sig = try! privateKey.signature(for: msg)
        if !publicKey.isValidSignature(sig, for: msg) {
            fatalError("verify failed")
        }
    }
    let elapsed = clock.now - start
    let ms = Double(elapsed.components.seconds) * 1000 + Double(elapsed.components.attoseconds) / 1e15
    let b = [UInt8](sig)
    let checksum = (UInt32(b[0]) << 24) | (UInt32(b[1]) << 16) | (UInt32(b[2]) << 8) | UInt32(b[3])
    return (String(checksum), ms)
}

func hmacBench() -> (String, Double) {
    let keyBytes = (0..<32).map { UInt8(($0 * 7 + 3) & 0xff) }
    let key = SymmetricKey(data: keyBytes)
    let msg = (0..<hmacMsgBytes).map { UInt8(($0 * 31 + 7) & 0xff) }
    let clock = ContinuousClock()
    let start = clock.now
    var digest = [UInt8]()
    for _ in 0..<hmacIters {
        digest = Array(HMAC<SHA256>.authenticationCode(for: msg, using: key))
    }
    let elapsed = clock.now - start
    let ms = Double(elapsed.components.seconds) * 1000 + Double(elapsed.components.attoseconds) / 1e15
    return (hexString(digest), ms)
}

func aesGcmBench() -> (String, Double) {
    let keyBytes = (0..<32).map { UInt8(($0 * 7 + 3) & 0xff) }
    let key = SymmetricKey(data: keyBytes)
    var nonceBase = (0..<12).map { UInt8(($0 * 3 + 11) & 0xff) }
    let msg = (0..<aesMsgBytes).map { UInt8(($0 * 31 + 7) & 0xff) }
    let aad = Data("bench-aad-000001".utf8)
    let clock = ContinuousClock()
    let start = clock.now
    var tag = Data()
    for it in 0..<aesIters {
        nonceBase[8] = UInt8((it >> 24) & 0xff)
        nonceBase[9] = UInt8((it >> 16) & 0xff)
        nonceBase[10] = UInt8((it >> 8) & 0xff)
        nonceBase[11] = UInt8(it & 0xff)
        let nonce = try! AES.GCM.Nonce(data: nonceBase)
        let sealed = try! AES.GCM.seal(msg, using: key, nonce: nonce, authenticating: aad)
        tag = sealed.tag
        let pt = try! AES.GCM.open(sealed, using: key, authenticating: aad)
        if pt.count != msg.count || pt.first != msg.first || pt.last != msg.last {
            fatalError("aes failed")
        }
    }
    let elapsed = clock.now - start
    let ms = Double(elapsed.components.seconds) * 1000 + Double(elapsed.components.attoseconds) / 1e15
    return (hexString([UInt8](tag)), ms)
}
