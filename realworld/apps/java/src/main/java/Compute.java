import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpExchange;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.zip.GZIPOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicBoolean;

final class Compute {
    static HttpClient http;
    static String slowBase;
    static final AtomicBoolean aggregateGcDone = new AtomicBoolean();

    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ParseItem {
        @JsonProperty("value") public long value;
    }

    public static class BigItem {
        public int id;
        public String name;
        public String email;
        public boolean active;
        public int score;
    }

    static void largeJson(HttpExchange ex) throws IOException {
        List<BigItem> items = new ArrayList<>(2000);
        for (int i = 0; i < 2000; i++) {
            BigItem it = new BigItem();
            it.id = i;
            it.name = "user-" + i;
            it.email = "user-" + i + "@example.com";
            it.active = i % 2 == 0;
            it.score = (i * 37) % 1000;
            items.add(it);
        }
        byte[] body = Main.MAPPER.writeValueAsBytes(items);
        String ae = ex.getRequestHeaders().getFirst("Accept-Encoding");
        if (ae != null && ae.contains("gzip")) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            try (GZIPOutputStream gz = new GZIPOutputStream(bos)) {
                gz.write(body);
            }
            body = bos.toByteArray();
            ex.getResponseHeaders().set("Content-Encoding", "gzip");
        }
        ex.getResponseHeaders().set("Content-Type", "application/json");
        ex.sendResponseHeaders(200, body.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(body);
        }
    }

    static void parse(HttpExchange ex) throws IOException {
        try {
            ParseItem[] items = Main.MAPPER.readValue(Http.readAll(ex, 4 << 20), ParseItem[].class);
            long sum = 0;
            for (ParseItem it : items) sum += it.value;
            Http.sendJson(ex, 200, "{\"count\":" + items.length + ",\"sum\":" + sum + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 400, "{\"error\":\"bad request\"}");
        }
    }

    static void hash(HttpExchange ex) throws IOException, NoSuchAlgorithmException {
        byte[] body = Http.readAll(ex, 4 << 20);
        String hex = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body));
        Http.sendJson(ex, 200, "{\"sha256\":\"" + hex + "\",\"bytes\":" + body.length + "}");
    }

    static int slowValue(String json) {
        try {
            JsonNode n = Main.MAPPER.readTree(json);
            return n != null && n.has("value") ? n.get("value").asInt() : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    static void aggregate(HttpExchange ex) throws IOException {
        if (aggregateGcDone.compareAndSet(false, true)) System.gc();
        try {
            HttpRequest ra = HttpRequest.newBuilder(URI.create(slowBase + "/a")).GET().build();
            HttpRequest rb = HttpRequest.newBuilder(URI.create(slowBase + "/b")).GET().build();
            HttpRequest rc = HttpRequest.newBuilder(URI.create(slowBase + "/c")).GET().build();
            CompletableFuture<String> fa = http.sendAsync(ra, HttpResponse.BodyHandlers.ofString()).thenApply(HttpResponse::body);
            CompletableFuture<String> fb = http.sendAsync(rb, HttpResponse.BodyHandlers.ofString()).thenApply(HttpResponse::body);
            CompletableFuture<String> fc = http.sendAsync(rc, HttpResponse.BodyHandlers.ofString()).thenApply(HttpResponse::body);
            CompletableFuture.allOf(fa, fb, fc).join();
            int sum = slowValue(fa.join()) + slowValue(fb.join()) + slowValue(fc.join());
            Http.sendJson(ex, 200, "{\"ok\":true,\"sum\":" + sum + "}");
        } catch (Exception e) {
            Http.sendJson(ex, 502, "{\"error\":\"upstream error\"}");
        }
    }
}
