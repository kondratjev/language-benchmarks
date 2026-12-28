import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import io.ktor.http.*
import io.ktor.http.content.PartData
import io.ktor.server.application.*
import io.ktor.server.engine.*
import io.ktor.server.netty.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.server.websocket.*
import io.ktor.utils.io.jvm.javaio.toInputStream
import io.ktor.utils.io.readAvailable
import io.ktor.websocket.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.json.*
import org.mindrot.jbcrypt.BCrypt
import redis.clients.jedis.JedisPool
import redis.clients.jedis.JedisPoolConfig
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.channels.FileChannel
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.security.MessageDigest
import java.sql.Connection
import java.time.Duration
import java.util.zip.GZIPOutputStream
import kotlin.time.Duration.Companion.seconds

fun main() {
    val dbRaw = System.getenv("DATABASE_URL")
    var user = "bench"; var pass = "bench"
    if (dbRaw != null && dbRaw.contains("://")) {
        val u = URI.create(dbRaw)
        if (u.userInfo != null) {
            val cred = u.userInfo.split(":", limit = 2)
            user = cred[0]; if (cred.size > 1) pass = cred[1]
        }
    }
    val cfg = HikariConfig().apply {
        jdbcUrl = parseDbUrl(dbRaw); username = user; password = pass
        maximumPoolSize = 20; minimumIdle = 20; connectionTimeout = 10000; initializationFailTimeout = -1
    }
    ds = HikariDataSource(cfg)
    var dbReady = false
    for (attempt in 0 until 120) {
        if (dbReady) break
        try { ds.connection.use { c -> c.prepareStatement("SELECT 1").use { it.execute() } }; dbReady = true }
        catch (e: Exception) { Thread.sleep(250) }
    }
    if (!dbReady) throw IllegalStateException("db not ready")

    val (rh, rp) = parseRedis(System.getenv("REDIS_URL"))
    val pc = JedisPoolConfig().apply { maxTotal = 20; maxIdle = 20; minIdle = 20 }
    redis = JedisPool(pc, rh, rp)
    var redisReady = false
    for (attempt in 0 until 120) {
        if (redisReady) break
        try { redis.resource.use { it.ping() }; redisReady = true }
        catch (e: Exception) { Thread.sleep(250) }
    }
    if (!redisReady) throw IllegalStateException("redis not ready")

    slowBase = envOr("SLOW_BASE", "http://bench-slow:9000").trimEnd('/')
    s3Endpoint = envOr("S3_ENDPOINT", "http://bench-s3:9000").trimEnd('/')
    s3Bucket = envOr("S3_BUCKET", "bench")
    s3Access = envOr("S3_ACCESS_KEY", "minioadmin")
    s3Secret = envOr("S3_SECRET_KEY", "minioadmin")
    s3Region = envOr("S3_REGION", "us-east-1")
    initS3()
    httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build()

    val staticBuf = ByteArray(262144) { ((it * 31 + 7) and 0xFF).toByte() }
    Files.write(Path.of("/tmp/static.bin"), staticBuf)

    Files.createDirectories(Path.of("/tmp/upload"))
    uploadChannels = Array(UPLOAD_SLOTS) { slot ->
        Array(2) { k ->
            FileChannel.open(
                Path.of("/tmp/upload/$slot-file${k + 1}.bin"),
                StandardOpenOption.CREATE, StandardOpenOption.READ, StandardOpenOption.WRITE
            )
        }
    }

    startGrpc()

    embeddedServer(Netty, port = 8000, host = "0.0.0.0") {
        install(WebSockets) {
            pingPeriod = 20.seconds
            timeout = 15.seconds
            maxFrameSize = 64 * 1024
        }
        routing {
            get("/health") { call.respondJson(HttpStatusCode.OK, """{"ok":true}""") }

            get("/static.bin") {
                call.response.header(HttpHeaders.ContentType, "application/octet-stream")
                call.respondFile(java.io.File("/tmp/static.bin"))
            }

            get("/delay") {
                val ms = (call.request.queryParameters["ms"]?.toIntOrNull() ?: 10).coerceIn(0, 1000)
                delay(ms.toLong())
                call.respondJson(HttpStatusCode.OK, """{"ms":$ms}""")
            }

            get("/links/{code}") {
                val code = call.parameters["code"] ?: ""
                try {
                    val row = dbQuery { c ->
                        c.prepareStatement("SELECT code, url FROM links WHERE code = ?").use { ps ->
                            ps.setString(1, code)
                            ps.executeQuery().use { rs -> if (rs.next()) rs.getString(1) to rs.getString(2) else null }
                        }
                    }
                    if (row == null) call.respondJson(HttpStatusCode.NotFound, """{"error":"not found"}""")
                    else call.respondJson(HttpStatusCode.OK, """{"code":${qs(row.first)},"url":${qs(row.second)}}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            post("/links") {
                try {
                    val body = call.readAll(1 shl 20)
                    val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8)) as? JsonObject
                    val url = el?.get("url")?.jsonPrimitive?.contentOrNull
                    if (url.isNullOrEmpty()) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    val code = "gen-" + linkCounter.incrementAndGet()
                    dbQuery { c -> c.prepareStatement("INSERT INTO links(code, url) VALUES (?, ?)").use { ps -> ps.setString(1, code); ps.setString(2, url); ps.executeUpdate() } }
                    call.respondJson(HttpStatusCode.OK, """{"ok":true}""")
                } catch (e: Exception) {
                    val status = if (e is java.sql.SQLException) HttpStatusCode.InternalServerError else HttpStatusCode.BadRequest
                    val msg = if (e is java.sql.SQLException) """{"error":"db error"}""" else """{"error":"bad request"}"""
                    try { call.respondJson(status, msg) } catch (ignored: Exception) {}
                }
            }

            post("/graphql") {
                val query: String
                try {
                    val body = call.readAll(1 shl 20)
                    val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8)) as? JsonObject
                    query = el?.get("query")?.jsonPrimitive?.contentOrNull ?: throw IllegalArgumentException()
                } catch (e: Exception) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                val out = withContext(IO) { executeGraphql(query) }
                call.respondJson(HttpStatusCode.OK, out)
            }

            get("/queries") {
                var count = call.request.queryParameters["count"]?.toIntOrNull() ?: 20
                if (count < 1) count = 1
                if (count > 100) count = 100
                try {
                    val sum = withContext(IO) {
                        coroutineScope {
                            val defs = (1..count).map { i -> async { queryUrlLength(i) } }
                            defs.awaitAll().sumOf { it.toLong() }
                        }
                    }
                    call.respondJson(HttpStatusCode.OK, """{"count":$count,"sum":$sum}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            get("/top-links") {
                try {
                    val sb = StringBuilder("[")
                    dbQuery { c ->
                        c.prepareStatement("SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100").use { ps ->
                            ps.executeQuery().use { rs ->
                                var first = true
                                while (rs.next()) {
                                    if (!first) sb.append(',')
                                    first = false
                                    sb.append("""{"id":${rs.getLong(1)},"code":${qs(rs.getString(2))},"url":${qs(rs.getString(3))},"clicks":${rs.getInt(4)},"updated_at":${rs.getLong(5)}}""")
                                }
                            }
                        }
                    }
                    sb.append(']')
                    call.respondText(sb.toString(), ContentType.Application.Json, HttpStatusCode.OK)
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            get("/fortunes") {
                try {
                    val rows = dbQuery { c ->
                        val list = mutableListOf<Pair<Int, String>>()
                        c.prepareStatement("SELECT id, message FROM fortunes").use { ps ->
                            ps.executeQuery().use { rs -> while (rs.next()) list.add(rs.getInt(1) to rs.getString(2)) }
                        }
                        list
                    }.toMutableList()
                    rows.add(0 to "Additional fortune added at request time.")
                    rows.sortBy { it.second }
                    val sb = StringBuilder(1024)
                    sb.append("<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>")
                    for ((id, message) in rows) {
                        sb.append("<tr><td>").append(id).append("</td><td>")
                        for (ch in message) {
                            when (ch) {
                                '&' -> sb.append("&amp;")
                                '<' -> sb.append("&lt;")
                                '>' -> sb.append("&gt;")
                                '"' -> sb.append("&quot;")
                                else -> sb.append(ch)
                            }
                        }
                        sb.append("</td></tr>")
                    }
                    sb.append("</table></body></html>")
                    call.respondText(sb.toString(), ContentType.parse("text/html; charset=utf-8"), HttpStatusCode.OK)
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            post("/batch-write") {
                var count: Int? = null
                try {
                    val body = call.readAll(1 shl 20)
                    val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8)) as? JsonObject
                    count = el?.get("count")?.jsonPrimitive?.intOrNull
                } catch (e: Exception) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                if (count == null || count < 1 || count > 100) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                try {
                    val sql = buildString {
                        append("INSERT INTO batch_items(n, payload) VALUES ")
                        for (i in 0 until count) { if (i > 0) append(','); append("(?,?)") }
                    }
                    dbQuery { c ->
                        c.prepareStatement(sql).use { ps ->
                            for (i in 0 until count) { ps.setInt(2 * i + 1, i); ps.setString(2 * i + 2, "batch-$i-" + "x".repeat(32)) }
                            ps.executeUpdate()
                        }
                    }
                    call.respondJson(HttpStatusCode.OK, """{"ok":true,"rows":$count}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            post("/transfer") {
                val from: Int; val to: Int; val amount: Long
                try {
                    val body = call.readAll(1 shl 20)
                    val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8)) as? JsonObject ?: throw IllegalArgumentException()
                    val f = el["from"]?.jsonPrimitive ?: throw IllegalArgumentException()
                    val t = el["to"]?.jsonPrimitive ?: throw IllegalArgumentException()
                    val a = el["amount"]?.jsonPrimitive ?: throw IllegalArgumentException()
                    // integral check: must parse as long and be integral (no fraction)
                    from = f.longOrNull?.toInt() ?: throw IllegalArgumentException()
                    to = t.longOrNull?.toInt() ?: throw IllegalArgumentException()
                    amount = a.longOrNull ?: throw IllegalArgumentException()
                    if (f.content.contains('.') || t.content.contains('.') || a.content.contains('.')) throw IllegalArgumentException()
                } catch (e: Exception) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                if (from < 1 || from > 10 || to < 1 || to > 10 || from == to || amount <= 0) {
                    call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post
                }
                try {
                    val outcome = dbQuery { c: Connection ->
                        c.autoCommit = false
                        var committed = false
                        try {
                            val aId = minOf(from, to); val bId = maxOf(from, to)
                            var balA = 0L; var balB = 0L
                            c.prepareStatement("SELECT balance FROM accounts WHERE id = ? FOR UPDATE").use { ps ->
                                ps.setInt(1, aId); ps.executeQuery().use { rs -> if (rs.next()) balA = rs.getLong(1) }
                                ps.setInt(1, bId); ps.executeQuery().use { rs -> if (rs.next()) balB = rs.getLong(1) }
                            }
                            val balFrom = if (from == aId) balA else balB
                            if (balFrom < amount) { c.rollback(); committed = true; return@dbQuery "insufficient" }
                            c.prepareStatement("UPDATE accounts SET balance = balance - ? WHERE id = ?").use { ps -> ps.setLong(1, amount); ps.setInt(2, from); ps.executeUpdate() }
                            c.prepareStatement("UPDATE accounts SET balance = balance + ? WHERE id = ?").use { ps -> ps.setLong(1, amount); ps.setInt(2, to); ps.executeUpdate() }
                            c.commit(); committed = true
                            "ok"
                        } catch (e: Exception) {
                            try { c.rollback() } catch (ignored: Exception) {}
                            throw e
                        } finally {
                            if (!committed) { try { c.rollback() } catch (ignored: Exception) {} }
                            try { c.autoCommit = true } catch (ignored: Exception) {}
                        }
                    }
                    if (outcome == "insufficient") call.respondJson(HttpStatusCode.BadRequest, """{"error":"insufficient"}""")
                    else call.respondJson(HttpStatusCode.OK, """{"ok":true}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            get("/auth/token") {
                try { call.respondJson(HttpStatusCode.OK, """{"token":${qs(makeToken())}}""") }
                catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"jwt error"}""") }
            }

            get("/auth") {
                val auth = call.request.header(HttpHeaders.Authorization)
                if (auth == null || !auth.startsWith("Bearer ")) { call.respondJson(HttpStatusCode.Unauthorized, """{"error":"unauthorized"}"""); return@get }
                val sub = verifyToken(auth.substring(7))
                if (sub == null) call.respondJson(HttpStatusCode.Unauthorized, """{"error":"unauthorized"}""")
                else call.respondJson(HttpStatusCode.OK, """{"ok":true,"sub":${qs(sub)}}""")
            }

            post("/csv-import") {
                try {
                    val ct = call.request.header(HttpHeaders.ContentType) ?: ""
                    if (!ct.lowercase().startsWith("multipart/form-data")) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    var fileBytes: ByteArray? = null
                    val mp = call.receiveMultipart()
                    while (true) {
                        val part = mp.readPart() ?: break
                        try {
                            if (part is PartData.FileItem && part.name == "file" && fileBytes == null) {
                                fileBytes = withContext(IO) {
                                    part.provider().toInputStream().use { inp ->
                                        val out = ByteArrayOutputStream()
                                        val buf = ByteArray(8192)
                                        while (true) {
                                            val n = inp.read(buf)
                                            if (n <= 0) break
                                            out.write(buf, 0, n)
                                            if (out.size() > (16 shl 20)) throw IOException("csv part too large")
                                        }
                                        out.toByteArray()
                                    }
                                }
                            }
                        } finally {
                            part.dispose()
                        }
                    }
                    val data = fileBytes ?: run { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    val (rows, checksum) = try { withContext(IO) { parseCsv(data) } }
                        catch (e: Exception) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    try { insertCsvRows(rows) }
                    catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}"""); return@post }
                    call.respondJson(HttpStatusCode.OK, """{"rows":${rows.size},"checksum":$checksum}""")
                } catch (e: Exception) {
                    try { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}""") } catch (ignored: Exception) {}
                }
            }

            get("/csv-export") {
                call.respondBytes(csvExportBytes(), ContentType.parse("text/csv; charset=utf-8"), HttpStatusCode.OK)
            }

            get("/pg-types") {
                try { call.respondBytes(pgTypesBytes(), ContentType.Application.Json, HttpStatusCode.OK) }
                catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            get("/range") {
                val start = call.request.queryParameters["start"]?.toIntOrNull() ?: 1
                val length = call.request.queryParameters["len"]?.toIntOrNull() ?: 20
                try { call.respondBytes(rangeScanBytes(start, length), ContentType.Application.Json, HttpStatusCode.OK) }
                catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            post("/upload") {
                try {
                    val ct = call.request.header(HttpHeaders.ContentType) ?: ""
                    if (!ct.lowercase().startsWith("multipart/form-data")) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    val slot = (uploadCounter.getAndIncrement() % UPLOAD_SLOTS).toInt()
                    var files = 0; var bytes = 0L
                    val mp = call.receiveMultipart()
                    while (true) {
                        val part = mp.readPart() ?: break
                        if (part is PartData.FileItem) {
                            val data = withContext(IO) {
                                part.provider().toInputStream().use { inp ->
                                    val out = java.io.ByteArrayOutputStream()
                                    val buf = ByteArray(8192)
                                    while (true) {
                                        val n = inp.read(buf)
                                        if (n <= 0) break
                                        out.write(buf, 0, n)
                                        if (out.size() > (16 shl 20)) throw IOException("upload part too large")
                                    }
                                    out.toByteArray()
                                }
                            }
                            if (files < 2) withContext(IO) {
                                uploadChannels[slot][files].truncate(data.size.toLong())
                                writeFully(uploadChannels[slot][files], data)
                            }
                            bytes += data.size
                            files++
                        }
                        part.dispose()
                    }
                    if (files == 0) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                    call.respondJson(HttpStatusCode.OK, """{"ok":true,"files":$files,"bytes":$bytes}""")
                } catch (e: Exception) {
                    try { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}""") } catch (ignored: Exception) {}
                }
            }

            post("/media") {
                val body = call.readAll(4 shl 20)
                val key = "media-" + ProcessHandle.current().pid() + "-" + mediaCounter.incrementAndGet() + ".bin"
                try { s3Put(key, body) }
                catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"s3 error"}"""); return@post }
                try {
                    dbQuery { c -> c.prepareStatement("INSERT INTO media(object_key, bytes) VALUES (?, ?)").use { ps -> ps.setString(1, key); ps.setInt(2, body.size); ps.executeUpdate() } }
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}"""); return@post }
                call.respondJson(HttpStatusCode.OK, """{"ok":true,"bytes":${body.size}}""")
            }

            get("/media/read") {
                try {
                    val bytes = s3Get("media-fixture.bin")
                    call.respondBytes(bytes, ContentType.parse("application/octet-stream"), HttpStatusCode.OK)
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"s3 error"}""") }
            }

            get("/stream") {
                call.response.header(HttpHeaders.ContentType, "application/octet-stream")
                call.respondOutputStream(ContentType.parse("application/octet-stream"), HttpStatusCode.OK) {
                    repeat(16) { write(streamBytes); flush() }
                }
            }

            get("/events") {
                call.response.header(HttpHeaders.CacheControl, "no-cache")
                try {
                    call.respondOutputStream(ContentType.parse("text/event-stream"), HttpStatusCode.OK) {
                        var tick = 0L
                        while (true) {
                            write(("data: {\"tick\":$tick}\n\n").toByteArray(StandardCharsets.UTF_8))
                            flush()
                            tick++
                            delay(250)
                        }
                    }
                } catch (e: kotlinx.coroutines.CancellationException) {
                    // client disconnected
                } catch (e: IOException) {
                    // client disconnected
                }
            }

            post("/parse") {
                try {
                    val body = call.readAll(4 shl 20)
                    val el = json.parseToJsonElement(String(body, StandardCharsets.UTF_8))
                    val arr = el as? JsonArray ?: throw IllegalArgumentException()
                    var sum = 0L
                    for (item in arr) {
                        val obj = item as? JsonObject ?: throw IllegalArgumentException()
                        val v = obj["value"]?.jsonPrimitive?.longOrNull ?: 0L
                        sum += v
                    }
                    call.respondJson(HttpStatusCode.OK, """{"count":${arr.size},"sum":$sum}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}""") }
            }

            post("/hash") {
                val (hex, count) = withContext(IO) {
                    val channel = call.request.receiveChannel()
                    val digest = MessageDigest.getInstance("SHA-256")
                    val buf = ByteArray(64 * 1024)
                    var remaining = 4 shl 20
                    var total = 0L
                    while (true) {
                        val n = channel.readAvailable(buf)
                        if (n == -1) break
                        if (n == 0) { if (!channel.awaitContent()) break else continue }
                        val take = minOf(n, remaining)
                        if (take > 0) { digest.update(buf, 0, take); total += take; remaining -= take }
                    }
                    digest.digest().joinToString("") { "%02x".format(it) } to total
                }
                call.respondJson(HttpStatusCode.OK, """{"sha256":"$hex","bytes":$count}""")
            }

            get("/nested") {
                call.respondText(nestedJson(), ContentType.Application.Json, HttpStatusCode.OK)
            }

            get("/large-json") {
                val sb = StringBuilder(140000)
                sb.append('[')
                for (i in 0 until 2000) {
                    if (i > 0) sb.append(',')
                    sb.append("""{"id":$i,"name":"user-$i","email":"user-$i@example.com","active":${i % 2 == 0},"score":${(i * 37) % 1000}}""")
                }
                sb.append(']')
                val ae = call.request.header(HttpHeaders.AcceptEncoding)
                if (ae != null && ae.contains("gzip")) {
                    val plain = sb.toString().toByteArray(StandardCharsets.UTF_8)
                    val compressed = withContext(IO) {
                        val bos = ByteArrayOutputStream()
                        GZIPOutputStream(bos).use { it.write(plain) }
                        bos.toByteArray()
                    }
                    call.response.header(HttpHeaders.ContentEncoding, "gzip")
                    call.respondBytes(compressed, ContentType.Application.Json, HttpStatusCode.OK)
                } else {
                    call.respondText(sb.toString(), ContentType.Application.Json, HttpStatusCode.OK)
                }
            }

            get("/aggregate") {
                if (aggregateGcDone.compareAndSet(false, true)) System.gc()
                try {
                    val sum = coroutineScope {
                        suspend fun fetch(path: String): String = withContext(IO) {
                            val req = HttpRequest.newBuilder(URI.create(slowBase + path))
                                .timeout(Duration.ofSeconds(10)).GET().build()
                            httpClient.send(req, HttpResponse.BodyHandlers.ofString()).body()
                        }
                        val fa = async { fetch("/a") }
                        val fb = async { fetch("/b") }
                        val fc = async { fetch("/c") }
                        slowValue(fa.await()) + slowValue(fb.await()) + slowValue(fc.await())
                    }
                    call.respondJson(HttpStatusCode.OK, """{"ok":true,"sum":$sum}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError.takeIf { false } ?: HttpStatusCode(502, "Bad Gateway"), """{"error":"upstream error"}""") }
            }

            get("/cache/stats") {
                call.respondJson(HttpStatusCode.OK, """{"db_queries":${cacheDbQueries.get()}}""")
            }

            get("/cache/{code}") {
                val code = call.parameters["code"] ?: ""
                try {
                    val url = cacheGet(code)
                    if (url == null) call.respondJson(HttpStatusCode.NotFound, """{"error":"not found"}""")
                    else call.respondJson(HttpStatusCode.OK, """{"code":${qs(code)},"url":${qs(url)}}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"db error"}""") }
            }

            get("/qr") {
                val png = Qr.buildPng()
                call.respondBytes(png, ContentType.parse("image/png"), HttpStatusCode.OK)
            }

            post("/password") {
                val pw = try { readPassword(call.readAll(1 shl 20)) } catch (e: Exception) { null }
                if (pw.isNullOrEmpty()) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                try {
                    val ok = withContext(IO) {
                        val hash = BCrypt.hashpw(pw, BCrypt.gensalt(10))
                        BCrypt.checkpw(pw, hash)
                    }
                    if (!ok) call.respondJson(HttpStatusCode.InternalServerError, """{"error":"internal error"}""")
                    else call.respondJson(HttpStatusCode.OK, """{"ok":true}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"internal error"}""") }
            }

            post("/argon2") {
                val pw = try { readPassword(call.readAll(1 shl 20)) } catch (e: Exception) { null }
                if (pw.isNullOrEmpty()) { call.respondJson(HttpStatusCode.BadRequest, """{"error":"bad request"}"""); return@post }
                try {
                    val ok = argon2Sem.withPermit { withContext(IO) { argon2Verify(pw, argon2Hash(pw)) } }
                    if (!ok) call.respondJson(HttpStatusCode.InternalServerError, """{"error":"internal error"}""")
                    else call.respondJson(HttpStatusCode.OK, """{"ok":true}""")
                } catch (e: Exception) { call.respondJson(HttpStatusCode.InternalServerError, """{"error":"internal error"}""") }
            }

            webSocket("/ws") { handleWs() }

            webSocket("/ws-broadcast") { handleWsBroadcast() }

            route("{tail...}") {
                handle { call.respondJson(HttpStatusCode.NotFound, """{"error":"not found"}""") }
            }
        }
    }.start(wait = false)
    // keep process alive (embeddedServer start(wait=false) + gRPC non-daemon threads)
    Thread.currentThread().join()
}
