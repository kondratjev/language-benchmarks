import java.io.ByteArrayOutputStream
import java.util.zip.CRC32
import java.util.zip.Deflater
import kotlin.math.abs
import kotlin.math.max

object Qr {
    private const val QR_PAYLOAD = "https://example.com/bench"
    private const val QR_SIZE = 25

    private fun gfMul(x: Int, y: Int): Int {
        var z = 0
        for (i in 7 downTo 0) {
            z = (z shl 1) xor ((z ushr 7) * 0x11d)
            if ((y and (1 shl i)) != 0) z = z xor x
        }
        return z and 0xff
    }

    private fun divisor(): ByteArray {
        val res = ByteArray(16)
        res[15] = 1
        var root = 1
        for (i in 0 until 16) {
            for (j in 0 until 16) {
                res[j] = gfMul(res[j].toInt() and 0xff, root).toByte()
                if (j + 1 < 16) res[j] = (res[j].toInt() xor (res[j + 1].toInt() and 0xff)).toByte()
            }
            root = gfMul(root, 2)
        }
        return res
    }

    private fun remainder(data: ByteArray, div: ByteArray): ByteArray {
        val res = ByteArray(16)
        for (b in data) {
            val factor = (b.toInt() and 0xff) xor (res[0].toInt() and 0xff)
            res.copyInto(res, 0, 1, 16)
            res[15] = 0
            for (i in 0 until 16) res[i] = (res[i].toInt() xor gfMul(div[i].toInt() and 0xff, factor)).toByte()
        }
        return res
    }

    private fun codewords(payload: ByteArray): ByteArray {
        val bits = ByteArray(224)
        var blen = 0
        fun appendBits(v: Int, n: Int) {
            for (k in n - 1 downTo 0) bits[blen++] = ((v ushr k) and 1).toByte()
        }
        appendBits(0x4, 4)
        appendBits(payload.size, 8)
        for (b in payload) appendBits(b.toInt() and 0xff, 8)
        repeat(4) { if (blen < 224) bits[blen++] = 0 }
        while (blen % 8 != 0) bits[blen++] = 0
        val dc = ByteArray(28)
        val full = blen / 8
        for (i in 0 until full) {
            var v = 0
            for (j in 0 until 8) v = (v shl 1) or bits[i * 8 + j].toInt()
            dc[i] = v.toByte()
        }
        val pads = byteArrayOf(0xEC.toByte(), 0x11)
        var k = 0
        for (pos in full until 28) dc[pos] = pads[k++ % 2]
        val ec = remainder(dc, divisor())
        val out = ByteArray(44)
        dc.copyInto(out, 0, 0, 28)
        ec.copyInto(out, 28, 0, 16)
        return out
    }

    private class Builder(val modules: ByteArray, val isFunc: ByteArray) {
        fun setFunc(x: Int, y: Int, dark: Boolean) {
            if (x < 0 || y < 0 || x >= QR_SIZE || y >= QR_SIZE) return
            modules[y * QR_SIZE + x] = if (dark) 1 else 0
            isFunc[y * QR_SIZE + x] = 1
        }
        fun finder(cx: Int, cy: Int) {
            for (dy in -4..4) for (dx in -4..4) {
                val dist = max(abs(dx), abs(dy))
                setFunc(cx + dx, cy + dy, dist != 2 && dist != 4)
            }
        }
        fun alignment(cx: Int, cy: Int) {
            for (dy in -2..2) for (dx in -2..2) {
                val dist = max(abs(dx), abs(dy))
                setFunc(cx + dx, cy + dy, dist != 1)
            }
        }
        fun format(mask: Int) {
            var rem = mask
            repeat(10) { rem = (rem shl 1) xor ((rem ushr 9) * 0x537) }
            val bits = ((mask shl 10) or rem) xor 0x5412
            for (i in 0 until 6) setFunc(8, i, ((bits ushr i) and 1) != 0)
            setFunc(8, 7, ((bits ushr 6) and 1) != 0)
            setFunc(8, 8, ((bits ushr 7) and 1) != 0)
            setFunc(7, 8, ((bits ushr 8) and 1) != 0)
            for (i in 9 until 15) setFunc(14 - i, 8, ((bits ushr i) and 1) != 0)
            for (i in 0 until 8) setFunc(24 - i, 8, ((bits ushr i) and 1) != 0)
            for (i in 8 until 15) setFunc(8, 25 - 15 + i, ((bits ushr i) and 1) != 0)
            setFunc(8, 25 - 8, true)
        }
    }

    private fun matrix(payload: ByteArray): ByteArray {
        val modules = ByteArray(QR_SIZE * QR_SIZE)
        val isFunc = ByteArray(QR_SIZE * QR_SIZE)
        val cws = codewords(payload)
        val q = Builder(modules, isFunc)
        for (i in 0 until QR_SIZE) {
            val even = (i and 1) == 0
            q.setFunc(6, i, even)
            q.setFunc(i, 6, even)
        }
        q.finder(3, 3); q.finder(21, 3); q.finder(3, 21)
        q.alignment(18, 18)
        q.format(0)
        val bitStream = ByteArray(352)
        var bpos = 0
        for (b in cws) for (k in 7 downTo 0) bitStream[bpos++] = ((b.toInt() ushr k) and 1).toByte()
        var idx = 0
        var right = 24
        while (right >= 1) {
            if (right == 6) right = 5
            for (vert in 0 until QR_SIZE) {
                for (j in 0 until 2) {
                    val x = right - j
                    val upward = ((right + 1) and 2) == 0
                    val y = if (upward) QR_SIZE - 1 - vert else vert
                    if (isFunc[y * QR_SIZE + x].toInt() == 0 && idx < 352) modules[y * QR_SIZE + x] = bitStream[idx++]
                }
            }
            right -= 2
        }
        for (y in 0 until QR_SIZE) for (x in 0 until QR_SIZE) {
            if (isFunc[y * QR_SIZE + x].toInt() == 0 && ((x + y) and 1) == 0) modules[y * QR_SIZE + x] = (modules[y * QR_SIZE + x].toInt() xor 1).toByte()
        }
        q.format(0)
        return modules
    }

    private fun zlib(data: ByteArray): ByteArray {
        val def = Deflater(Deflater.BEST_SPEED)
        try {
            def.setInput(data); def.finish()
            val out = ByteArrayOutputStream(2048)
            val buf = ByteArray(4096)
            while (!def.finished()) {
                val n = def.deflate(buf)
                if (n > 0) out.write(buf, 0, n) else if (def.needsInput()) break
            }
            return out.toByteArray()
        } finally { def.end() }
    }

    private fun chunk(out: ByteArrayOutputStream, tag: String, data: ByteArray) {
        val tagBytes = tag.toByteArray(Charsets.US_ASCII)
        out.write((data.size ushr 24) and 0xff); out.write((data.size ushr 16) and 0xff)
        out.write((data.size ushr 8) and 0xff); out.write(data.size and 0xff)
        out.write(tagBytes); out.write(data)
        val crc = CRC32(); crc.update(tagBytes); crc.update(data)
        val c = crc.value
        out.write(((c ushr 24) and 0xff).toInt()); out.write(((c ushr 16) and 0xff).toInt())
        out.write(((c ushr 8) and 0xff).toInt()); out.write((c and 0xff).toInt())
    }

    fun buildPng(): ByteArray {
        val scale = 12; val border = 4
        val mat = matrix(QR_PAYLOAD.toByteArray(Charsets.US_ASCII))
        val px = (QR_SIZE + border * 2) * scale
        val rb = (px + 7) / 8
        val stride = 1 + rb
        val tail = rb * 8 - px
        val raw = ByteArray(px * stride)
        val white = ByteArray(rb) { 0xff.toByte() }
        white[rb - 1] = (0xff shl tail).toByte()
        val row = ByteArray(rb)
        var y = 0
        repeat(border * scale) { raw[y * stride] = 0; white.copyInto(raw, y * stride + 1); y++ }
        for (my in 0 until QR_SIZE) {
            white.copyInto(row)
            for (mx in 0 until QR_SIZE) {
                if (mat[my * QR_SIZE + mx].toInt() == 0) continue
                val start = (border + mx) * scale
                for (x in start until start + scale) row[x ushr 3] = (row[x ushr 3].toInt() and (0x80 ushr (x and 7)).inv()).toByte()
            }
            repeat(scale) { raw[y * stride] = 0; row.copyInto(raw, y * stride + 1); y++ }
        }
        repeat(border * scale) { raw[y * stride] = 0; white.copyInto(raw, y * stride + 1); y++ }
        val idat = zlib(raw)
        val ihdr = ByteArray(13)
        ihdr[0] = (px ushr 24).toByte(); ihdr[1] = (px ushr 16).toByte(); ihdr[2] = (px ushr 8).toByte(); ihdr[3] = px.toByte()
        ihdr[4] = (px ushr 24).toByte(); ihdr[5] = (px ushr 16).toByte(); ihdr[6] = (px ushr 8).toByte(); ihdr[7] = px.toByte()
        ihdr[8] = 1
        val png = ByteArrayOutputStream(idat.size + 128)
        png.write(byteArrayOf(137.toByte(), 80, 78, 71, 13, 10, 26, 10))
        chunk(png, "IHDR", ihdr); chunk(png, "IDAT", idat); chunk(png, "IEND", ByteArray(0))
        return png.toByteArray()
    }
}
