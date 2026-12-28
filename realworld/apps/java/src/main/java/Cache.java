import com.sun.net.httpserver.HttpExchange;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.JedisPool;

import java.io.IOException;
import java.net.URI;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

final class Cache {
    static JedisPool redis;
    static final AtomicLong cacheDbQueries = new AtomicLong();
    static final ConcurrentHashMap<String, CompletableFuture<String>> cacheInflight = new ConcurrentHashMap<>();

    static String[] parseRedis(String raw) {
        if (raw == null || raw.isEmpty()) raw = "redis://bench-redis:6379";
        if (raw.startsWith("redis://")) {
            URI u = URI.create(raw);
            return new String[]{u.getHost(), String.valueOf(u.getPort() > 0 ? u.getPort() : 6379)};
        }
        String[] p = raw.split(":");
        return new String[]{p[0], p.length > 1 ? p[1] : "6379"};
    }

    static String fetchCache(String code) {
        String url = null;
        try (Connection c = Db.ds.getConnection();
             PreparedStatement ps = c.prepareStatement("SELECT url FROM links WHERE code = ?")) {
            ps.setString(1, code);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) url = rs.getString(1);
            }
            cacheDbQueries.incrementAndGet();
        } catch (SQLException e) {
            cacheDbQueries.incrementAndGet();
            return null;
        }
        if (url != null) {
            try (Jedis j = redis.getResource()) {
                j.psetex("cache:link:" + code, 100, url);
            } catch (Exception ignored) {
            }
        }
        return url;
    }

    static void cacheRead(HttpExchange ex, String code) throws IOException {
        try {
            String key = "cache:link:" + code;
            String url = null;
            try (Jedis j = redis.getResource()) {
                url = j.get(key);
            } catch (Exception ignored) {
            }
            if (url == null) {
                CompletableFuture<String> mine = new CompletableFuture<>();
                CompletableFuture<String> prev = cacheInflight.putIfAbsent(code, mine);
                if (prev != null) {
                    url = prev.get();
                } else {
                    try {
                        url = fetchCache(code);
                        mine.complete(url);
                    } catch (Throwable t) {
                        mine.completeExceptionally(t);
                        throw t;
                    } finally {
                        cacheInflight.remove(code, mine);
                    }
                }
            }
            if (url == null) {
                Http.sendJson(ex, 404, "{\"error\":\"not found\"}");
                return;
            }
            Http.sendJson(ex, 200, "{\"code\":\"" + code + "\",\"url\":\"" + url + "\"}");
        } catch (Exception e) {
            Http.sendJson(ex, 500, "{\"error\":\"db error\"}");
        }
    }
}
