import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpExchange;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Date;

final class Auth {
    static final String JWT_SECRET = "realworld-secret-2026-32-bytes-key";

    static byte[] b64UrlDecode(String s) {
        byte[] b = Base64.getUrlDecoder().decode(s);
        return b;
    }

    static void authToken(HttpExchange ex) throws IOException {
        try {
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .subject("bench")
                    .expirationTime(new Date(4102444800L * 1000L))
                    .issueTime(new Date())
                    .build();
            SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
            jwt.sign(new MACSigner(JWT_SECRET.getBytes(StandardCharsets.UTF_8)));
            Http.sendJson(ex, 200, "{\"token\":" + Main.MAPPER.writeValueAsString(jwt.serialize()) + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"jwt error\"}");
        }
    }

    static void auth(HttpExchange ex) throws IOException {
        String auth = ex.getRequestHeaders().getFirst("Authorization");
        if (auth == null || !auth.startsWith("Bearer ")) {
            Http.sendJson(ex, 401, "{\"error\":\"unauthorized\"}");
            return;
        }
        try {
            SignedJWT jwt = SignedJWT.parse(auth.substring(7));
            if (!"HS256".equals(jwt.getHeader().getAlgorithm().getName())) {
                Http.sendJson(ex, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            JWSVerifier verifier = new MACVerifier(JWT_SECRET.getBytes(StandardCharsets.UTF_8));
            if (!jwt.verify(verifier)) {
                Http.sendJson(ex, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            JWTClaimsSet claims = jwt.getJWTClaimsSet();
            String sub = claims.getSubject();
            java.util.Date exp = claims.getExpirationTime();
            if (sub == null || sub.isEmpty() || exp == null || exp.getTime() / 1000L <= System.currentTimeMillis() / 1000L) {
                Http.sendJson(ex, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            Http.sendJson(ex, 200, "{\"ok\":true,\"sub\":" + Main.MAPPER.writeValueAsString(sub) + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 401, "{\"error\":\"unauthorized\"}");
        }
    }
}
