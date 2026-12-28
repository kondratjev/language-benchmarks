import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import java.nio.charset.StandardCharsets
import java.util.HexFormat
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

internal const val ED_ITERS = 10_000
internal const val HMAC_ITERS = 20_000
internal const val HMAC_MSG_BYTES = 4096
internal const val AES_ITERS = 20_000
internal const val AES_MSG_BYTES = 4096

internal fun fnv1a(buf: ByteArray, passes: Int): Int {
    var h = 0x811C9DC5.toInt()
    repeat(passes) {
        for (b in buf) {
            h = h xor (b.toInt() and 0xff)
            h *= 16777619
        }
    }
    return h
}

internal fun hex(data: ByteArray): String {
    val digits = "0123456789abcdef".toCharArray()
    val out = CharArray(data.size * 2)
    for (i in data.indices) {
        val v = data[i].toInt() and 0xff
        out[i * 2] = digits[v ushr 4]
        out[i * 2 + 1] = digits[v and 0xf]
    }
    return String(out)
}

internal fun ed25519Bench() {
    val seed = ByteArray(32) { it.toByte() }
    val msg = ByteArray(64) { ((it * 7 + 3) and 0xff).toByte() }
    val priv = Ed25519PrivateKeyParameters(seed, 0)
    val pub: Ed25519PublicKeyParameters = priv.generatePublicKey()
    val signer = Ed25519Signer()
    val verifier = Ed25519Signer()
    var sig = ByteArray(64)
    val t = System.nanoTime()
    repeat(ED_ITERS) {
        signer.init(true, priv)
        signer.update(msg, 0, msg.size)
        sig = signer.generateSignature()
        verifier.init(false, pub)
        verifier.update(msg, 0, msg.size)
        check(verifier.verifySignature(sig)) { "ed25519 verify failed" }
    }
    val checksum = ((sig[0].toInt() and 0xff).toLong() shl 24) or
        ((sig[1].toInt() and 0xff).toLong() shl 16) or
        ((sig[2].toInt() and 0xff).toLong() shl 8) or
        (sig[3].toInt() and 0xff).toLong()
    report("ed25519", msSince(t), checksum.toString())
}

internal fun hmacBench() {
    val key = ByteArray(32) { ((it * 7 + 3) and 0xff).toByte() }
    val msg = ByteArray(HMAC_MSG_BYTES) { ((it * 31 + 7) and 0xff).toByte() }
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(key, "HmacSHA256"))
    var digest = ByteArray(32)
    val t = System.nanoTime()
    repeat(HMAC_ITERS) { digest = mac.doFinal(msg) }
    report("hmac", msSince(t), HexFormat.of().formatHex(digest))
}

internal fun aesGcmBench() {
    val key = ByteArray(32) { ((it * 7 + 3) and 0xff).toByte() }
    val nonce = ByteArray(12) { ((it * 3 + 11) and 0xff).toByte() }
    val msg = ByteArray(AES_MSG_BYTES) { ((it * 31 + 7) and 0xff).toByte() }
    val aad = "bench-aad-000001".toByteArray(StandardCharsets.UTF_8)
    val keySpec = SecretKeySpec(key, "AES")
    val enc = Cipher.getInstance("AES/GCM/NoPadding")
    val dec = Cipher.getInstance("AES/GCM/NoPadding")
    var ct = ByteArray(0)
    var tag = ByteArray(16)
    val t = System.nanoTime()
    for (it in 0 until AES_ITERS) {
        nonce[8] = (it ushr 24).toByte()
        nonce[9] = (it ushr 16).toByte()
        nonce[10] = (it ushr 8).toByte()
        nonce[11] = it.toByte()
        val spec = GCMParameterSpec(128, nonce)
        enc.init(Cipher.ENCRYPT_MODE, keySpec, spec)
        enc.updateAAD(aad)
        ct = enc.doFinal(msg)
        dec.init(Cipher.DECRYPT_MODE, keySpec, spec)
        dec.updateAAD(aad)
        val pt = dec.doFinal(ct)
        check(pt.size == msg.size && pt[0] == msg[0] && pt[pt.size - 1] == msg[msg.size - 1]) { "aes failed" }
        tag = ct.copyOfRange(ct.size - 16, ct.size)
    }
    report("aesgcm", msSince(t), HexFormat.of().formatHex(tag))
}

