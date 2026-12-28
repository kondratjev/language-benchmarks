import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.Locale
import kotlin.math.roundToLong

internal const val HASH_BYTES = 64 * 1024 * 1024
internal const val HASH_PASSES = 4

internal fun want(only: Set<String>?, name: String) = only == null || name in only

internal fun msSince(startNs: Long) = (System.nanoTime() - startNs) / 1_000_000.0

internal fun report(name: String, ms: Double, checksum: String) {
    println(String.format(Locale.ROOT, """{"bench":"%s","ms":%.3f,"checksum":"%s"}""", name, ms, checksum))
}

internal fun report(name: String, ms: Double, checksum: String, size: Int) {
    println(
        String.format(
            Locale.ROOT, """{"bench":"%s","ms":%.3f,"checksum":"%s","size":%d}""",
            name, ms, checksum, size,
        ),
    )
}

internal fun ndjsonBench(path: String) {
    var matched = 0L
    var idSum = 0L
    var latSum = 0L
    val t = System.nanoTime()
    File(path).bufferedReader(StandardCharsets.UTF_8, 64 * 1024).use { reader ->
        while (true) {
            val line = reader.readLine() ?: break
            if (line.isEmpty()) continue
            val ev = JSON.parseToJsonElement(line).jsonObject
            if (ev["ok"]!!.jsonPrimitive.boolean && ev["status"]!!.jsonPrimitive.int < 500) {
                matched++
                idSum += ev["id"]!!.jsonPrimitive.int
                latSum += (ev["latency_ms"]!!.jsonPrimitive.double * 100.0).roundToLong()
            }
        }
    }
    report("ndjson", msSince(t), "$matched:$idSum:$latSum")
}

fun main(args: Array<String>) {
    Locale.setDefault(Locale.ROOT)
    val onlyEnv = System.getenv("MICRO_ONLY")
    val only = if (!onlyEnv.isNullOrEmpty()) onlyEnv.split(",").toSet() else null
    val ndjsonPath = if (args.isNotEmpty()) args[0] else "data/events.ndjson"

    if (want(only, "fib")) {
        val t = System.nanoTime()
        val r = fib(FIB_N.toLong())
        report("fib", msSince(t), r.toString())
    }
    if (want(only, "sieve")) {
        val t = System.nanoTime()
        val r = sieve(SIEVE_N)
        report("sieve", msSince(t), r.toString())
    }
    var buf: ByteArray? = null
    if (want(only, "hash") || want(only, "sha256")) {
        buf = ByteArray(HASH_BYTES) { (it * 31 + 7).toByte() }
    }
    if (want(only, "hash")) {
        val t = System.nanoTime()
        val r = fnv1a(buf!!, HASH_PASSES)
        report("hash", msSince(t), r.toUInt().toString())
    }
    if (want(only, "sha256")) {
        val t = System.nanoTime()
        val digest = MessageDigest.getInstance("SHA-256").digest(buf)
        report("sha256", msSince(t), hex(digest))
    }
    if (want(only, "gzip")) {
        val pattern = GZIP_PATTERN.toByteArray(StandardCharsets.US_ASCII)
        val input = ByteArray(GZIP_BYTES) { pattern[it % pattern.size] }
        val t = System.nanoTime()
        val gr = gzipBench(input)
        val ms = (System.nanoTime() - t) / 1e6
        report("gzip", ms, fnv1a(gr.out, 1).toUInt().toString() + ":" + gr.acc, gr.size)
    }
    if (want(only, "brotli")) {
        val pattern = GZIP_PATTERN.toByteArray(StandardCharsets.US_ASCII)
        val input = ByteArray(GZIP_BYTES) { pattern[it % pattern.size] }
        val t = System.nanoTime()
        val br = brotliBench(input)
        val ms = (System.nanoTime() - t) / 1e6
        report("brotli", ms, fnv1a(br.out, 1).toUInt().toString() + ":" + br.acc, br.size)
    }
    if (want(only, "regex")) regexBench()
    if (want(only, "sort")) sortBench()
    if (want(only, "alloc")) allocBench()
    if (want(only, "json")) {
        val t = System.nanoTime()
        val r = jsonBench()
        report("json", msSince(t), r.toString())
    }
    if (want(only, "msgpack")) {
        val t = System.nanoTime()
        val r = msgpackBench()
        report("msgpack", msSince(t), r.toString())
    }
    if (want(only, "spawn")) spawnBench()
    if (want(only, "dot")) dotBench()
    if (want(only, "lru")) lruBench()
    if (want(only, "ed25519")) ed25519Bench()
    if (want(only, "base64")) base64Bench()
    if (want(only, "html")) htmlBench()
    if (want(only, "hmac")) hmacBench()
    if (want(only, "matmul")) matmulBench()
    if (want(only, "aesgcm")) aesGcmBench()
    if (want(only, "url")) urlBench()
    if (want(only, "datetime")) {
        val t = System.nanoTime()
        val r = datetimeBench()
        report("datetime", msSince(t), r.toString())
    }
    if (want(only, "bigint")) {
        val t = System.nanoTime()
        val r = bigintBench()
        report("bigint", msSince(t), r.toString())
    }
    if (want(only, "jsonschema")) {
        val t = System.nanoTime()
        val r = jsonschemaBench()
        report("jsonschema", msSince(t), r.toString())
    }
    if (want(only, "ndjson")) ndjsonBench(ndjsonPath)
}

