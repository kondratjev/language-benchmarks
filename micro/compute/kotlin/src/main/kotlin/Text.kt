import com.fasterxml.jackson.databind.ObjectMapper
import com.networknt.schema.JsonSchemaFactory
import com.networknt.schema.SpecVersion
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.msgpack.jackson.dataformat.MessagePackFactory
import java.net.URI
import java.net.URLDecoder
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.Base64
import java.util.LinkedHashMap

private const val JSON_ITERS = 100_000
private const val REGEX_ITERS = 100_000
private const val MSGPACK_ITERS = 200_000
private const val BASE64_BYTES = 65536
private const val BASE64_ITERS = 200
private const val HTML_BYTES = 65536
private const val HTML_ITERS = 1000
private const val URL_ITERS = 2000
private const val PAYLOAD =
    """{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}"""
private const val REGEX_STRING = "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$"
private const val JSON_SCHEMA_DOC =
    """{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}"""
private val JACKSON = ObjectMapper()

private val URL_TARGETS = arrayOf(
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
)
private val FORM_BODIES = arrayOf(
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
)
private val HTML_PATTERN = byteArrayOf(
    97, 98, 60, 38, 62, 34, 39, 32, 10, 208.toByte(), 159.toByte(), 209.toByte(), 128.toByte(),
    208.toByte(), 184.toByte(), 208.toByte(), 178.toByte(), 208.toByte(), 181.toByte(),
    209.toByte(), 130.toByte(), 240.toByte(), 159.toByte(), 154.toByte(), 128.toByte(),
    32, 32, 32, 32, 32, 32, 32,
)
private val REGEX_INPUTS = arrayOf(
    "alice@example.com",
    "bob.smith+tag@sub.example.co.uk",
    "not-an-email",
    "user@localhost",
    "USER@EXAMPLE.COM",
    "a@b.cd",
    "a@b.c",
    "first.last@domain.io",
    "first..last@domain.io",
    "user@domain..com",
    "user@-domain.com",
    "test_123@example.org",
    "test@sub-domain.example.com",
    " space@example.com",
    "user@example.com ",
    "plainaddress",
)

private val MSGPACK = ObjectMapper(MessagePackFactory())
internal val JSON = Json {}

internal fun regexBench() {
    val pattern = Regex(REGEX_STRING)
    val t = System.nanoTime()
    var matches = 0
    repeat(REGEX_ITERS) {
        for (s in REGEX_INPUTS) if (pattern.matches(s)) matches++
    }
    report("regex", msSince(t), matches.toString())
}

internal fun jsonBench(): Long {
    var acc = 0L
    repeat(JSON_ITERS) {
        val v = JSON.parseToJsonElement(PAYLOAD)
        val b = v.toString()
        acc += b.length + v.jsonObject["meta"]!!.jsonObject["level"]!!.jsonPrimitive.int
    }
    return acc
}

internal fun msgpackBench(): Long {
    val payload = LinkedHashMap<String, Any>()
    payload["id"] = 12345
    payload["name"] = "benchmark-user"
    payload["active"] = true
    payload["score"] = 98.5
    payload["tags"] = listOf("alpha", "beta", "gamma")
    val meta = LinkedHashMap<String, Any>()
    meta["region"] = "eu-west-1"
    meta["level"] = 7
    meta["notes"] = listOf("one", "two", "three")
    payload["meta"] = meta
    payload["values"] = listOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)
    val seed = MSGPACK.writeValueAsBytes(payload)
    var acc = 0L
    repeat(MSGPACK_ITERS) {
        @Suppress("UNCHECKED_CAST")
        val v = MSGPACK.readValue(seed, Map::class.java) as Map<String, Any>
        val b = MSGPACK.writeValueAsBytes(v)
        val m = v["meta"] as Map<*, *>
        val values = v["values"] as List<*>
        var sum = 0L
        for (e in values) sum += (e as Number).toLong()
        acc += b.size + (v["id"] as Number).toLong() + (m["level"] as Number).toLong() + sum
    }
    return acc
}

internal fun base64Bench() {
    val buf = ByteArray(BASE64_BYTES) { ((it * 31 + 7) and 0xff).toByte() }
    var acc = 0L
    val t = System.nanoTime()
    repeat(BASE64_ITERS) {
        val enc = Base64.getEncoder().encodeToString(buf)
        val dec = Base64.getDecoder().decode(enc)
        check(dec.size == buf.size && dec[0] == buf[0] && dec[dec.size - 1] == buf[buf.size - 1]) { "base64 failed" }
        acc += enc.length.toLong() + (enc[0].code and 0xff) + (enc[enc.length - 1].code and 0xff) +
            (dec[0].toInt() and 0xff) + (dec[dec.size - 1].toInt() and 0xff)
    }
    report("base64", msSince(t), acc.toString())
}

internal fun htmlBench() {
    val input = ByteArray(HTML_BYTES) { HTML_PATTERN[it % 32] }
    val out = ByteArray(HTML_BYTES * 2)
    val decoder = StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
    var len = 0
    val t = System.nanoTime()
    repeat(HTML_ITERS) {
        decoder.reset()
        decoder.decode(ByteBuffer.wrap(input))
        len = 0
        for (bv in input) {
            val b = bv.toInt() and 0xff
            when (b) {
                38 -> {
                    out[len++] = 38; out[len++] = 97; out[len++] = 109; out[len++] = 112; out[len++] = 59
                }
                60 -> {
                    out[len++] = 38; out[len++] = 108; out[len++] = 116; out[len++] = 59
                }
                62 -> {
                    out[len++] = 38; out[len++] = 103; out[len++] = 116; out[len++] = 59
                }
                34 -> {
                    out[len++] = 38; out[len++] = 113; out[len++] = 117; out[len++] = 111; out[len++] = 116; out[len++] = 59
                }
                39 -> {
                    out[len++] = 38; out[len++] = 35; out[len++] = 51; out[len++] = 57; out[len++] = 59
                }
                else -> out[len++] = bv
            }
        }
    }
    val h = fnv1a(out.copyOf(len), 1)
    report("html", msSince(t), h.toUInt().toString())
}

private fun formScore(s: String): Int {
    var score = 0
    for (pair in s.split("&")) {
        val eq = pair.indexOf('=')
        val k0 = if (eq >= 0) pair.substring(0, eq) else pair
        val v0 = if (eq >= 0) pair.substring(eq + 1) else ""
        val k = URLDecoder.decode(k0, StandardCharsets.UTF_8)
        val v = URLDecoder.decode(v0, StandardCharsets.UTF_8)
        score += k.toByteArray(StandardCharsets.UTF_8).size + v.toByteArray(StandardCharsets.UTF_8).size
    }
    return score
}

internal fun urlBench() {
    var acc = 0L
    val t = System.nanoTime()
    repeat(URL_ITERS) {
        for (target in URL_TARGETS) {
            val u = URI.create(target)
            acc += u.scheme.length + u.host.length + u.port + u.rawPath.length
            if (u.rawQuery != null) acc += formScore(u.rawQuery)
        }
        for (form in FORM_BODIES) acc += formScore(form)
    }
    report("url", msSince(t), acc.toString())
}

internal fun datetimeBench(): Long {
    var acc = 0L
    for (i in 0 until 10000) {
        val epoch = 1700000000L + i.toLong() * 10007L
        val s = DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochSecond(epoch))
        acc += Instant.parse(s).epochSecond
    }
    return acc
}

internal fun jsonschemaBench(): Int {
    val factory = JsonSchemaFactory.getInstance(SpecVersion.VersionFlag.V202012)
    val schema = factory.getSchema(JACKSON.readTree(JSON_SCHEMA_DOC))
    var valid = 0
    for (i in 0 until 2000) {
        var name = "user-$i"
        var score = i % 101
        var tags = """["t${i % 7}"]"""
        var child = """{"flag":${i % 2 == 0}}"""
        when (i % 5) {
            1 -> score = 150
            2 -> name = "BAD NAME"
            3 -> tags = "null"
            4 -> child = """{"flag":"yes"}"""
        }
        val doc = if (i % 5 == 3) {
            """{"id":$i,"name":"$name","score":$score,"child":$child}"""
        } else {
            """{"id":$i,"name":"$name","score":$score,"tags":$tags,"child":$child}"""
        }
        if (schema.validate(JACKSON.readTree(doc)).isEmpty()) valid++
    }
    return valid
}

