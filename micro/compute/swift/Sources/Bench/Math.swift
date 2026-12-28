import BigInt

let FIB_N = 38
let SIEVE_N = 50_000_000
let DOT_N = 4_000_000
let LRU_CAP = 4096
let LRU_OPS = 500_000
let LRU_KEYS = 100_000
let MM_N = 120
let MM_ITERS = 3

func fib(_ n: Int) -> Int {
    if n < 2 { return n }
    return fib(n - 1) + fib(n - 2)
}

func sieve(_ n: Int) -> Int {
    var composite = [UInt8](repeating: 0, count: n)
    var count = 0
    for i in 2..<n {
        if composite[i] == 0 {
            count += 1
            if i * i < n {
                var j = i * i
                while j < n {
                    composite[j] = 1
                    j += i
                }
            }
        }
    }
    return count
}

func dotBench() -> Int {
    var a = [Double](repeating: 0, count: DOT_N)
    var b = [Double](repeating: 0, count: DOT_N)
    for i in 0..<DOT_N {
        a[i] = Double(i % 1024) * 0.5
        b[i] = Double((i * 31 + 7) % 1024) * 0.25
    }
    var sum = 0.0
    for _ in 0..<5 {
        sum = 0
        for i in 0..<DOT_N { sum += a[i] * b[i] }
    }
    return Int((sum * 8).rounded())
}

func lruBench() -> Int {
    // JS Map keeps insertion order; move-to-end on hit, evict oldest over cap.
    // Keys are in 0..<LRU_KEYS, so order is a doubly-linked list in arrays.
    var cache = [Int](repeating: 0, count: LRU_KEYS)
    var present = [Bool](repeating: false, count: LRU_KEYS)
    var prev = [Int](repeating: -1, count: LRU_KEYS)
    var next = [Int](repeating: -1, count: LRU_KEYS)
    var head = -1
    var tail = -1
    var size = 0
    func unlink(_ key: Int) {
        let p = prev[key], n = next[key]
        if p >= 0 { next[p] = n } else { head = n }
        if n >= 0 { prev[n] = p } else { tail = p }
        prev[key] = -1
        next[key] = -1
        size -= 1
    }
    func appendTail(_ key: Int) {
        prev[key] = tail
        next[key] = -1
        if tail >= 0 { next[tail] = key } else { head = key }
        tail = key
        size += 1
    }
    var acc = 0
    var x: UInt32 = 2463534242
    for op in 0..<LRU_OPS {
        x ^= x << 13
        x ^= x >> 17
        x ^= x << 5
        let key = Int(x % UInt32(LRU_KEYS))
        if present[key] {
            let v = cache[key]
            acc += v
            unlink(key)
            appendTail(key)
        } else {
            let val = (op * 31 + 7) % 1000
            cache[key] = val
            present[key] = true
            appendTail(key)
            if size > LRU_CAP {
                let oldest = head
                acc += cache[oldest]
                present[oldest] = false
                unlink(oldest)
            }
        }
    }
    return acc
}

func matmulBench() -> Int {
    let n = MM_N
    var a = [Double](repeating: 0, count: n * n)
    var b = [Double](repeating: 0, count: n * n)
    var c = [Double](repeating: 0, count: n * n)
    for i in 0..<n {
        for j in 0..<n {
            a[i * n + j] = Double((i * 31 + j * 17) % 1000) / 1000
            b[i * n + j] = Double((i * 13 + j * 29) % 1000) / 1000
        }
    }
    var total = 0.0
    for _ in 0..<MM_ITERS {
        total = 0
        for i in 0..<n {
            let io = i * n
            for j in 0..<n {
                var s = 0.0
                for k in 0..<n { s += a[io + k] * b[k * n + j] }
                c[io + j] = s
                total += s
            }
        }
    }
    _ = c
    return Int((total * 1000).rounded())
}

func bigintBench() -> Int {
    var acc = BigInt(1)
    for i in 2...2000 { acc *= BigInt(i) }
    return Int(acc % BigInt(1000000007))
}
