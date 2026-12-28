import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.atomic.AtomicLong

internal val mediaCounter = AtomicLong()
internal val uploadCounter = AtomicLong()

internal const val UPLOAD_SLOTS = 64
internal lateinit var uploadChannels: Array<Array<FileChannel>>
internal val STREAM_CHUNK = 64 * 1024
internal val streamBytes = ByteArray(STREAM_CHUNK) { i -> ((i * 31 + 7) and 0xff).toByte() }

internal fun writeFully(ch: FileChannel, data: ByteArray) {
    val buf = ByteBuffer.wrap(data)
    var pos = 0L
    while (buf.hasRemaining()) {
        val n = ch.write(buf, pos)
        if (n <= 0) throw IOException("short write to slot file")
        pos += n
    }
}
