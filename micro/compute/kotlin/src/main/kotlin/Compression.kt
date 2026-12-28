import com.aayushatharva.brotli4j.Brotli4jLoader
import com.aayushatharva.brotli4j.decoder.Decoder
import com.aayushatharva.brotli4j.encoder.Encoder
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

internal const val GZIP_BYTES = 65536
internal const val GZIP_ITERS = 200
internal const val BROTLI_ITERS = 200
internal const val GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n"

internal data class ZRes(val acc: Long, val size: Int, val out: ByteArray)

private class Gzip6OutputStream(out: OutputStream) : GZIPOutputStream(out) {
    init {
        def.setLevel(6)
    }
}

internal fun gzipBench(input: ByteArray): ZRes {
    var acc = 0L
    val outBuf = ByteArray(GZIP_BYTES)
    val compressed = ByteArrayOutputStream(1024)
    repeat(GZIP_ITERS) {
        compressed.reset()
        Gzip6OutputStream(compressed).use { it.write(input) }
        GZIPInputStream(ByteArrayInputStream(compressed.toByteArray())).use { `in` ->
            var total = 0
            while (true) {
                val n = `in`.read(outBuf)
                if (n <= 0) break
                total += n
            }
            acc += total
        }
    }
    return ZRes(acc, compressed.size(), outBuf)
}

internal fun brotliBench(input: ByteArray): ZRes {
    Brotli4jLoader.ensureAvailability()
    val params = Encoder.Parameters.create(4, 22, Encoder.Mode.GENERIC)
    var acc = 0L
    var size = 0
    var lastOut = ByteArray(0)
    repeat(BROTLI_ITERS) {
        val comp = Encoder.compress(input, params)
        val out = Decoder.decompress(comp).decompressedData
        acc += out.size
        size = comp.size
        lastOut = out
    }
    return ZRes(acc, size, lastOut)
}

