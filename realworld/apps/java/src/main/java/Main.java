import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;
import redis.clients.jedis.JedisPoolConfig;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Duration;
import java.util.concurrent.Executors;

public final class Main {
    static final ObjectMapper MAPPER = new ObjectMapper()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    public static void main(String[] args) throws Exception {
        System.setProperty("sun.net.httpserver.nodelay", "true");
        String dbRaw = System.getenv("DATABASE_URL");
        String user = "bench", pass = "bench";
        if (dbRaw != null && dbRaw.contains("://")) {
            URI u = URI.create(dbRaw);
            if (u.getUserInfo() != null) {
                String[] cred = u.getUserInfo().split(":", 2);
                user = cred[0];
                if (cred.length > 1) pass = cred[1];
            }
        }
        HikariConfig cfg = new HikariConfig();
        cfg.setJdbcUrl(Db.parseDbUrl(dbRaw));
        cfg.setUsername(user);
        cfg.setPassword(pass);
        cfg.setMaximumPoolSize(20);
        cfg.setMinimumIdle(20);
        cfg.setConnectionTimeout(10000);
        cfg.setInitializationFailTimeout(-1);
        Db.ds = new HikariDataSource(cfg);
        boolean dbReady = false;
        for (int attempt = 0; attempt < 120 && !dbReady; attempt++) {
            try (Connection c = Db.ds.getConnection(); PreparedStatement ps = c.prepareStatement("SELECT 1")) {
                ps.execute();
                dbReady = true;
            } catch (Exception e) {
                Thread.sleep(250);
            }
        }
        if (!dbReady) throw new IllegalStateException("db not ready");

        String[] rh = Cache.parseRedis(System.getenv("REDIS_URL"));
        JedisPoolConfig pc = new JedisPoolConfig();
        pc.setMaxTotal(20);
        pc.setMaxIdle(20);
        pc.setMinIdle(20);
        Cache.redis = new JedisPool(pc, rh[0], Integer.parseInt(rh[1]));
        boolean redisReady = false;
        for (int attempt = 0; attempt < 120 && !redisReady; attempt++) {
            try (Jedis j = Cache.redis.getResource()) {
                j.ping();
                redisReady = true;
            } catch (Exception e) {
                Thread.sleep(250);
            }
        }
        if (!redisReady) throw new IllegalStateException("redis not ready");

        Compute.slowBase = System.getenv("SLOW_BASE");
        if (Compute.slowBase == null || Compute.slowBase.isEmpty()) Compute.slowBase = "http://bench-slow:9000";
        Compute.slowBase = Compute.slowBase.replaceAll("/+$", "");
        String s3Endpoint = Http.envOr("S3_ENDPOINT", "http://bench-s3:9000").replaceAll("/+$", "");
        Media.s3Bucket = Http.envOr("S3_BUCKET", "bench");
        String s3Access = Http.envOr("S3_ACCESS_KEY", "minioadmin");
        String s3Secret = Http.envOr("S3_SECRET_KEY", "minioadmin");
        String s3Region = Http.envOr("S3_REGION", "us-east-1");
        Media.s3 = S3Client.builder()
                .endpointOverride(URI.create(s3Endpoint))
                .region(Region.of(s3Region))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(s3Access, s3Secret)))
                .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(true).build())
                .build();
        Compute.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

        byte[] staticBuf = new byte[262144];
        for (int i = 0; i < staticBuf.length; i++) staticBuf[i] = (byte) ((i * 31 + 7) & 0xFF);
        Files.write(Path.of("/tmp/static.bin"), staticBuf);

        Files.createDirectories(Path.of("/tmp/upload"));
        Media.uploadChannels = new FileChannel[Media.UPLOAD_SLOTS][2];
        for (int slot = 0; slot < Media.UPLOAD_SLOTS; slot++) {
            for (int k = 0; k < 2; k++) {
                Media.uploadChannels[slot][k] = FileChannel.open(
                        Path.of("/tmp/upload/" + slot + "-file" + (k + 1) + ".bin"),
                        StandardOpenOption.CREATE, StandardOpenOption.READ, StandardOpenOption.WRITE);
            }
        }

        HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", 8000), 1024);
        server.createContext("/", Main::handle);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.start();
        // gRPC server-streaming on :8001; WebSocket on its own :8002
        // (both cannot share a port — see Grpc.java / Ws.java).
        Grpc.start();
        Ws.start();
        Sse.start();
    }

    static void handle(HttpExchange ex) {
        try {
            String method = ex.getRequestMethod();
            URI uri = ex.getRequestURI();
            String path = uri.getPath();
            if (method.equals("GET") && path.equals("/health")) {
                Http.sendText(ex, 200, "{\"ok\":true}", "application/json");
            } else if (method.equals("GET") && path.equals("/static.bin")) {
                try (InputStream in = Files.newInputStream(Path.of("/tmp/static.bin"))) {
                    ex.getResponseHeaders().set("Content-Type", "application/octet-stream");
                    ex.sendResponseHeaders(200, 262144);
                    try (OutputStream os = ex.getResponseBody()) { in.transferTo(os); }
                }
            } else if (method.equals("GET") && path.equals("/delay")) {
                int ms = Math.max(0, Math.min(1000, Http.queryParam(uri.getRawQuery(), "ms", 10)));
                Thread.sleep(ms);
                Http.sendJson(ex, 200, "{\"ms\":" + ms + "}");
            } else if (method.equals("GET") && path.startsWith("/links/")) {
                Db.getLink(ex, path.substring("/links/".length()));
            } else if (method.equals("POST") && path.equals("/links")) {
                Db.createLink(ex);
            } else if (method.equals("POST") && path.equals("/graphql")) {
                Graphql.handle(ex);
            } else if (method.equals("GET") && path.equals("/queries")) {
                Db.queries(ex, uri.getRawQuery());
            } else if (method.equals("GET") && path.equals("/top-links")) {
                Db.topLinks(ex);
            } else if (method.equals("GET") && path.equals("/fortunes")) {
                Db.fortunes(ex);
            } else if (method.equals("POST") && path.equals("/batch-write")) {
                Db.batchWrite(ex);
            } else if (method.equals("POST") && path.equals("/transfer")) {
                Db.transfer(ex);
            } else if (method.equals("GET") && path.equals("/auth/token")) {
                Auth.authToken(ex);
            } else if (method.equals("GET") && path.equals("/auth")) {
                Auth.auth(ex);
            } else if (method.equals("POST") && path.equals("/csv-import")) {
                Db.csvImport(ex);
            } else if (method.equals("GET") && path.equals("/csv-export")) {
                Db.csvExport(ex);
            } else if (method.equals("GET") && path.equals("/pg-types")) {
                Db.pgTypes(ex);
            } else if (method.equals("GET") && path.equals("/range")) {
                Db.rangeScan(ex, uri.getRawQuery());
            } else if (method.equals("POST") && path.equals("/upload")) {
                Media.upload(ex);
            } else if (method.equals("POST") && path.equals("/media")) {
                Media.media(ex);
            } else if (method.equals("GET") && path.equals("/media/read")) {
                Media.mediaRead(ex);
            } else if (method.equals("GET") && path.equals("/stream")) {
                Media.stream(ex);
            } else if (method.equals("POST") && path.equals("/parse")) {
                Compute.parse(ex);
            } else if (method.equals("POST") && path.equals("/hash")) {
                Compute.hash(ex);
            } else if (method.equals("GET") && path.equals("/nested")) {
                Http.sendJson(ex, 200, Http.nestedJson());
            } else if (method.equals("GET") && path.equals("/large-json")) {
                Compute.largeJson(ex);
            } else if (method.equals("GET") && path.equals("/aggregate")) {
                Compute.aggregate(ex);
            } else if (method.equals("GET") && path.equals("/cache/stats")) {
                Http.sendText(ex, 200, "{\"db_queries\":" + Cache.cacheDbQueries.get() + "}", "application/json");
            } else if (method.equals("GET") && path.startsWith("/cache/")) {
                Cache.cacheRead(ex, path.substring("/cache/".length()));
            } else if (method.equals("GET") && path.equals("/qr")) {
                byte[] png = Qr.buildQrPng();
                ex.getResponseHeaders().set("Content-Type", "image/png");
                ex.sendResponseHeaders(200, png.length);
                try (OutputStream os = ex.getResponseBody()) { os.write(png); }
            } else if (method.equals("POST") && path.equals("/password")) {
                Kdf.password(ex);
            } else if (method.equals("POST") && path.equals("/argon2")) {
                Kdf.argon2(ex);
            } else {
                Http.sendText(ex, 404, "{\"error\":\"not found\"}", "application/json");
            }
        } catch (Throwable t) {
            try {
                Http.sendText(ex, 500, "{\"error\":\"server error\"}", "application/json");
            } catch (Throwable ignored) {
            }
        } finally {
            ex.close();
        }
    }
}
