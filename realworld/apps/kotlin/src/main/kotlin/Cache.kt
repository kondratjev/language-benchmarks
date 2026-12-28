import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withContext
import redis.clients.jedis.JedisPool
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

internal lateinit var redis: JedisPool

internal val cacheDbQueries = AtomicLong()
internal val cacheInflight = ConcurrentHashMap<String, CompletableDeferred<String?>>()

internal fun parseRedis(raw0: String?): Pair<String, Int> {
    var raw = raw0
    if (raw.isNullOrEmpty()) raw = "redis://bench-redis:6379"
    if (raw.startsWith("redis://")) {
        val u = URI.create(raw)
        return u.host to if (u.port > 0) u.port else 6379
    }
    val p = raw.split(":")
    return p[0] to (p.getOrNull(1)?.toIntOrNull() ?: 6379)
}

internal fun fetchCache(code: String): String? {
    var url: String? = null
    try {
        ds.connection.use { c ->
            c.prepareStatement("SELECT url FROM links WHERE code = ?").use { ps ->
                ps.setString(1, code)
                ps.executeQuery().use { rs -> if (rs.next()) url = rs.getString(1) }
            }
        }
        cacheDbQueries.incrementAndGet()
    } catch (e: Exception) {
        cacheDbQueries.incrementAndGet()
        return null
    }
    if (url != null) {
        try { redis.resource.use { j -> j.psetex("cache:link:$code", 100, url) } } catch (ignored: Exception) {}
    }
    return url
}

internal suspend fun cacheGet(code: String): String? {
    var url: String? = null
    try { redis.resource.use { j -> url = j.get("cache:link:$code") } } catch (ignored: Exception) {}
    if (url != null) return url
    val mine = CompletableDeferred<String?>()
    val prev = cacheInflight.putIfAbsent(code, mine)
    if (prev != null) return prev.await()
    try {
        val v = withContext(IO) { fetchCache(code) }
        mine.complete(v)
        return v
    } catch (t: Throwable) {
        mine.completeExceptionally(t)
        throw t
    } finally {
        cacheInflight.remove(code, mine)
    }
}
