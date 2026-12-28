import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters;
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters;
import org.bouncycastle.crypto.signers.Ed25519Signer;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HexFormat;

final class Crypto {
    static final int HASH_BYTES = 64 * 1024 * 1024;
    static final int HASH_PASSES = 4;
    static final int ED_ITERS = 10_000;
    static final int HMAC_ITERS = 20_000;
    static final int HMAC_MSG_BYTES = 4096;
    static final int AES_ITERS = 20_000;
    static final int AES_MSG_BYTES = 4096;

    static int fnv1a(byte[] buf, int passes) {
        int h = 0x811C9DC5;
        for (int p = 0; p < passes; p++) {
            for (int i = 0; i < buf.length; i++) {
                h ^= (buf[i] & 0xff);
                h *= 16777619;
            }
        }
        return h;
    }

    static String hex(byte[] data) {
        char[] out = new char[data.length * 2];
        final char[] digits = "0123456789abcdef".toCharArray();
        for (int i = 0; i < data.length; i++) {
            int v = data[i] & 0xff;
            out[i * 2] = digits[v >>> 4];
            out[i * 2 + 1] = digits[v & 0xf];
        }
        return new String(out);
    }

    static void ed25519Bench() {
        byte[] seed = new byte[32];
        for (int i = 0; i < seed.length; i++) seed[i] = (byte) i;
        byte[] msg = new byte[64];
        for (int i = 0; i < msg.length; i++) msg[i] = (byte) ((i * 7 + 3) & 0xff);
        Ed25519PrivateKeyParameters priv = new Ed25519PrivateKeyParameters(seed, 0);
        Ed25519PublicKeyParameters pub = priv.generatePublicKey();
        Ed25519Signer signer = new Ed25519Signer();
        Ed25519Signer verifier = new Ed25519Signer();
        byte[] sig = new byte[64];
        long t = System.nanoTime();
        for (int i = 0; i < ED_ITERS; i++) {
            signer.init(true, priv);
            signer.update(msg, 0, msg.length);
            sig = signer.generateSignature();
            verifier.init(false, pub);
            verifier.update(msg, 0, msg.length);
            if (!verifier.verifySignature(sig)) throw new IllegalStateException("ed25519 verify failed");
        }
        double ms = Bench.msSince(t);
        long checksum = ((long) (sig[0] & 0xff) << 24) | ((long) (sig[1] & 0xff) << 16)
                | ((long) (sig[2] & 0xff) << 8) | (sig[3] & 0xff);
        Bench.report("ed25519", ms, Long.toString(checksum));
    }

    static void hmacBench() throws Exception {
        byte[] key = new byte[32];
        for (int i = 0; i < key.length; i++) key[i] = (byte) ((i * 7 + 3) & 0xff);
        byte[] msg = new byte[HMAC_MSG_BYTES];
        for (int i = 0; i < msg.length; i++) msg[i] = (byte) ((i * 31 + 7) & 0xff);
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        byte[] digest = new byte[32];
        long t = System.nanoTime();
        for (int it = 0; it < HMAC_ITERS; it++) {
            digest = mac.doFinal(msg);
        }
        Bench.report("hmac", Bench.msSince(t), HexFormat.of().formatHex(digest));
    }

    static void aesGcmBench() throws Exception {
        byte[] key = new byte[32];
        for (int i = 0; i < key.length; i++) key[i] = (byte) ((i * 7 + 3) & 0xff);
        byte[] nonce = new byte[12];
        for (int i = 0; i < nonce.length; i++) nonce[i] = (byte) ((i * 3 + 11) & 0xff);
        byte[] msg = new byte[AES_MSG_BYTES];
        for (int i = 0; i < msg.length; i++) msg[i] = (byte) ((i * 31 + 7) & 0xff);
        byte[] aad = "bench-aad-000001".getBytes(StandardCharsets.UTF_8);
        SecretKeySpec keySpec = new SecretKeySpec(key, "AES");
        Cipher enc = Cipher.getInstance("AES/GCM/NoPadding");
        Cipher dec = Cipher.getInstance("AES/GCM/NoPadding");
        byte[] ct = new byte[0];
        byte[] tag = new byte[16];
        long t = System.nanoTime();
        for (int it = 0; it < AES_ITERS; it++) {
            // Each message gets a fresh nonce, as GCM requires.
            nonce[8] = (byte) (it >>> 24);
            nonce[9] = (byte) (it >>> 16);
            nonce[10] = (byte) (it >>> 8);
            nonce[11] = (byte) it;
            GCMParameterSpec spec = new GCMParameterSpec(128, nonce);
            enc.init(Cipher.ENCRYPT_MODE, keySpec, spec);
            enc.updateAAD(aad);
            ct = enc.doFinal(msg);
            dec.init(Cipher.DECRYPT_MODE, keySpec, spec);
            dec.updateAAD(aad);
            byte[] pt = dec.doFinal(ct);
            if (pt.length != msg.length || pt[0] != msg[0] || pt[pt.length - 1] != msg[msg.length - 1]) {
                throw new IllegalStateException("aes failed");
            }
            tag = Arrays.copyOfRange(ct, ct.length - 16, ct.length);
        }
        Bench.report("aesgcm", Bench.msSince(t), HexFormat.of().formatHex(tag));
    }
}
