import com.sun.net.httpserver.HttpExchange;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

final class Http {
    static void sendText(HttpExchange ex, int status, String body, String ctype) throws IOException {
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", ctype);
        ex.sendResponseHeaders(status, b.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(b);
        }
    }

    static void sendJson(HttpExchange ex, int status, String body) throws IOException {
        sendText(ex, status, body, "application/json");
    }

    static byte[] readAll(HttpExchange ex, int limit) throws IOException {
        try (InputStream in = ex.getRequestBody()) {
            byte[] data = in.readAllBytes();
            return data.length > limit ? java.util.Arrays.copyOf(data, limit) : data;
        }
    }

    static int queryParam(String rawQuery, String name, int def) {
        if (rawQuery == null) return def;
        for (String part : rawQuery.split("&")) {
            int eq = part.indexOf('=');
            String k = eq >= 0 ? part.substring(0, eq) : part;
            if (k.equals(name) && eq >= 0) {
                try {
                    return Integer.parseInt(part.substring(eq + 1));
                } catch (NumberFormatException ignored) {
                }
            }
        }
        return def;
    }

    // Fresh depth-6 width-4 tree (5461 nodes); hand-built so key order is v then c.
    static String nestedJson() {
        StringBuilder sb = new StringBuilder(1 << 15);
        appendNode(sb, 0, 0);
        return sb.toString();
    }

    private static void appendNode(StringBuilder sb, int depth, int acc) {
        sb.append("{\"v\":").append(depth * 1000 + acc);
        if (depth < 6) {
            sb.append(",\"c\":[");
            for (int i = 0; i < 4; i++) {
                if (i > 0) sb.append(',');
                appendNode(sb, depth + 1, acc * 4 + i);
            }
            sb.append(']');
        }
        sb.append('}');
    }

    static String envOr(String name, String fallback) {
        String v = System.getenv(name);
        return v == null || v.isEmpty() ? fallback : v;
    }
}
