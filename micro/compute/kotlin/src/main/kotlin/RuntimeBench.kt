import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking

private const val SORT_N = 2_000_000
private const val ALLOC_N = 500_000
private const val SPAWN_N = 100_000

internal fun sortBench() {
    val arr = IntArray(SORT_N)
    var x = 0x92D68CA2.toInt()
    for (i in 0 until SORT_N) {
        x = x xor (x shl 13)
        x = x xor (x ushr 17)
        x = x xor (x shl 5)
        arr[i] = x
    }
    val t = System.nanoTime()
    arr.sort()
    var sum = 0L
    for (v in arr) sum += v.toUInt().toLong()
    report("sort", msSince(t), sum.toString())
}

private class AllocRec {
    var id = 0
    var v = 0
}

internal fun allocBench() {
    val t = System.nanoTime()
    var total = 0L
    repeat(10) {
        val recs = Array(ALLOC_N) { AllocRec() }
        for (i in 0 until ALLOC_N) {
            recs[i].id = i
            recs[i].v = (i * 17) % 1000
        }
        total = 0
        for (r in recs) if ((r.id and 1) == 0) total += r.v
    }
    report("alloc", msSince(t), total.toString())
}

internal fun spawnBench() {
    val results = IntArray(SPAWN_N)
    val t = System.nanoTime()
    // Kotlin-idiomatic analog of Java virtual threads: 100k lightweight coroutines.
    runBlocking {
        val jobs = List(SPAWN_N) { v -> async(Dispatchers.Default) { results[v] = (v * 31 + 7) % 1000 } }
        jobs.awaitAll()
    }
    var total = 0L
    for (r in results) total += r
    report("spawn", msSince(t), total.toString())
}

