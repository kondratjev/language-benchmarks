import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpExchange;
import org.bouncycastle.crypto.generators.Argon2BytesGenerator;
import org.bouncycastle.crypto.params.Argon2Parameters;
import org.mindrot.jbcrypt.BCrypt;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.concurrent.Semaphore;

final class Kdf {
    static final SecureRandom RNG = new SecureRandom();
    static final Semaphore ARGON2_SEM = new Semaphore(8);
    static final String ARGON2_PREFIX = "$argon2id$v=19$m=16384,t=2,p=1$";

    static String readPassword(HttpExchange ex) throws IOException {
        try {
            JsonNode root = Main.MAPPER.readTree(Http.readAll(ex, 1 << 20));
            if (root != null && root.has("password") && root.get("password").isTextual()) {
                return root.get("password").asText();
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    static void password(HttpExchange ex) throws IOException {
        String pw = readPassword(ex);
        if (pw == null || pw.isEmpty()) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        try {
            String hash = BCrypt.hashpw(pw, BCrypt.gensalt(10));
            boolean ok = BCrypt.checkpw(pw, hash);
            if (!ok) Http.sendJson(ex, 500, "{\"error\":\"internal error\"}");
            else Http.sendJson(ex, 200, "{\"ok\":true}");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"internal error\"}");
        }
    }

    static byte[] argon2Derive(byte[] pw, byte[] salt) {
        Argon2Parameters params = new Argon2Parameters.Builder(Argon2Parameters.ARGON2_id)
                .withSalt(salt)
                .withIterations(2)
                .withMemoryAsKB(16384)
                .withParallelism(1)
                .withVersion(Argon2Parameters.ARGON2_VERSION_13)
                .build();
        Argon2BytesGenerator gen = new Argon2BytesGenerator();
        gen.init(params);
        byte[] out = new byte[32];
        gen.generateBytes(pw, out, 0, out.length);
        return out;
    }

    static String argon2Hash(String pw) {
        byte[] salt = new byte[16];
        RNG.nextBytes(salt);
        byte[] key = argon2Derive(pw.getBytes(StandardCharsets.UTF_8), salt);
        Base64.Encoder b64 = Base64.getEncoder().withoutPadding();
        return ARGON2_PREFIX + b64.encodeToString(salt) + "$" + b64.encodeToString(key);
    }

    static boolean argon2Verify(String pw, String encoded) {
        if (!encoded.startsWith(ARGON2_PREFIX)) return false;
        String[] parts = encoded.split("\\$");
        if (parts.length != 6) return false;
        byte[] salt, expected;
        try {
            salt = Base64.getDecoder().decode(parts[4]);
            expected = Base64.getDecoder().decode(parts[5]);
        } catch (IllegalArgumentException e) {
            return false;
        }
        if (salt.length != 16 || expected.length != 32) return false;
        byte[] actual = argon2Derive(pw.getBytes(StandardCharsets.UTF_8), salt);
        return MessageDigest.isEqual(actual, expected);
    }

    static void argon2(HttpExchange ex) throws IOException {
        String pw = readPassword(ex);
        if (pw == null || pw.isEmpty()) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
            return;
        }
        boolean acquired = false;
        try {
            ARGON2_SEM.acquire();
            acquired = true;
            boolean ok = argon2Verify(pw, argon2Hash(pw));
            if (!ok) Http.sendJson(ex, 500, "{\"error\":\"internal error\"}");
            else Http.sendJson(ex, 200, "{\"ok\":true}");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"internal error\"}");
        } finally {
            if (acquired) ARGON2_SEM.release();
        }
    }
}
