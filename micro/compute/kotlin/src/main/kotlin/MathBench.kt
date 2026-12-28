import java.math.BigInteger
import kotlin.math.roundToLong

internal const val FIB_N = 38
internal const val SIEVE_N = 50_000_000
internal const val DOT_N = 4_000_000
internal const val LRU_CAP = 4096
internal const val LRU_OPS = 500_000
internal const val LRU_KEYS = 100_000
internal const val MM_N = 120
internal const val MM_ITERS = 3

internal fun fib(n: Long): Long = if (n < 2) n else fib(n - 1) + fib(n - 2)

internal fun sieve(n: Int): Int {
    val composite = BooleanArray(n)
    var count = 0
    for (i in 2 until n) {
        if (!composite[i]) {
            count++
            val ii = i.toLong() * i
            if (ii < n) {
                var j = ii
                while (j < n) {
                    composite[j.toInt()] = true
                    j += i
                }
            }
        }
    }
    return count
}

internal fun dotBench() {
    val a = DoubleArray(DOT_N)
    val b = DoubleArray(DOT_N)
    for (i in 0 until DOT_N) {
        a[i] = (i % 1024) * 0.5
        b[i] = ((i * 31 + 7) % 1024) * 0.25
    }
    val t = System.nanoTime()
    var sum = 0.0
    repeat(5) {
        sum = 0.0
        for (i in 0 until DOT_N) sum += a[i] * b[i]
    }
    report("dot", msSince(t), (sum * 8.0).roundToLong().toString())
}

internal fun lruBench() {
    val map = HashMap<Int, Int>(LRU_CAP * 2)
    val keys = IntArray(LRU_CAP)
    val vals = IntArray(LRU_CAP)
    val prev = IntArray(LRU_CAP)
    val next = IntArray(LRU_CAP)
    var head = -1
    var tail = -1
    var count = 0
    var acc = 0L
    var x = 0x92D68CA2.toInt()
    val t = System.nanoTime()
    for (op in 0 until LRU_OPS) {
        x = x xor (x shl 13)
        x = x xor (x ushr 17)
        x = x xor (x shl 5)
        val key = Integer.remainderUnsigned(x, LRU_KEYS)
        val existing = map[key]
        if (existing != null) {
            val idx = existing
            acc += vals[idx]
            if (idx != head) {
                val p = prev[idx]
                val n = next[idx]
                if (p >= 0) next[p] = n else head = n
                if (n >= 0) prev[n] = p else tail = p
                prev[idx] = -1
                next[idx] = head
                if (head >= 0) prev[head] = idx else tail = idx
                head = idx
            }
        } else {
            val nidx: Int
            if (count < LRU_CAP) {
                nidx = count++
            } else {
                nidx = tail
                acc += vals[nidx]
                map.remove(keys[nidx])
                if (prev[nidx] >= 0) next[prev[nidx]] = -1 else head = -1
                tail = prev[nidx]
            }
            keys[nidx] = key
            vals[nidx] = (op * 31 + 7) % 1000
            map[key] = nidx
            prev[nidx] = -1
            next[nidx] = head
            if (head >= 0) prev[head] = nidx else tail = nidx
            head = nidx
        }
    }
    report("lru", msSince(t), acc.toString())
}

internal fun matmulBench() {
    val n = MM_N
    val a = Array(n) { DoubleArray(n) }
    val b = Array(n) { DoubleArray(n) }
    val c = Array(n) { DoubleArray(n) }
    for (i in 0 until n) {
        for (j in 0 until n) {
            a[i][j] = ((i * 31 + j * 17) % 1000) / 1000.0
            b[i][j] = ((i * 13 + j * 29) % 1000) / 1000.0
        }
    }
    var total = 0.0
    val t = System.nanoTime()
    repeat(MM_ITERS) {
        total = 0.0
        for (i in 0 until n) {
            val ai = a[i]
            val ci = c[i]
            for (j in 0 until n) {
                var s = 0.0
                for (k in 0 until n) s += ai[k] * b[k][j]
                ci[j] = s
                total += s
            }
        }
    }
    report("matmul", msSince(t), (total * 1000).roundToLong().toString())
}

internal fun bigintBench(): Long {
    var acc = BigInteger.ONE
    for (i in 2..2000) acc = acc.multiply(BigInteger.valueOf(i.toLong()))
    return acc.mod(BigInteger.valueOf(1000000007L)).toLong()
}

