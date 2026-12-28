import Foundation

func benchReport(_ name: String, _ ms: Double, _ checksum: String, _ size: Int? = nil) {
    var line = "{\"bench\":\"\(name)\",\"ms\":\(String(format: "%.3f", ms)),\"checksum\":\(benchJsonString(checksum))"
    if let size {
        line += ",\"size\":\(size)"
    }
    line += "}"
    print(line)
}

func benchJsonString(_ s: String) -> String {
    var out = "\""
    for scalar in s.unicodeScalars {
        switch scalar {
        case "\"": out += "\\\""
        case "\\": out += "\\\\"
        case "\n": out += "\\n"
        case "\r": out += "\\r"
        case "\t": out += "\\t"
        default:
            if scalar.value < 0x20 {
                out += String(format: "\\u%04x", scalar.value)
            } else {
                out.unicodeScalars.append(scalar)
            }
        }
    }
    out += "\""
    return out
}

func benchMs(_ start: Date) -> Double {
    Date().timeIntervalSince(start) * 1000.0
}

func timedReport(_ name: String, _ body: () -> Int) {
    let t = Date()
    let r = body()
    benchReport(name, benchMs(t), String(r))
}

let only = Set(
    (ProcessInfo.processInfo.environment["MICRO_ONLY"] ?? "")
        .split(separator: ",").map(String.init)
)
func want(_ name: String) -> Bool { only.isEmpty || only.contains(name) }

if want("fib") {
    let t = Date()
    let r = fib(FIB_N)
    benchReport("fib", benchMs(t), String(r))
}
if want("sieve") {
    let t = Date()
    let r = sieve(SIEVE_N)
    benchReport("sieve", benchMs(t), String(r))
}
if want("hash") || want("sha256") {
    var buf = [UInt8](repeating: 0, count: HASH_BYTES)
    for i in 0..<HASH_BYTES { buf[i] = UInt8((i * 31 + 7) & 0xff) }
    if want("hash") {
        let t = Date()
        let r = fnv1a(buf, HASH_PASSES)
        benchReport("hash", benchMs(t), String(r))
    }
    if want("sha256") {
        let t = Date()
        let r = sha256Bench(buf)
        benchReport("sha256", benchMs(t), r)
    }
}
if want("gzip") || want("brotli") {
    let pattern = [UInt8](GZIP_PATTERN.utf8)
    var input = [UInt8]()
    input.reserveCapacity(GZIP_BYTES)
    while input.count < GZIP_BYTES {
        input.append(contentsOf: pattern.prefix(min(pattern.count, GZIP_BYTES - input.count)))
    }
    if want("gzip") {
        let t = Date()
        let r = gzipBench(input)
        benchReport("gzip", benchMs(t), "\(fnv1a(r.out, 1)):\(r.acc)", r.size)
    }
    if want("brotli") {
        let t = Date()
        let r = brotliBench(input)
        benchReport("brotli", benchMs(t), "\(fnv1a(r.out, 1)):\(r.acc)", r.size)
    }
}
if want("regex") {
    timedReport("regex") { regexBench() }
}
if want("sort") {
    timedReport("sort") { Int(sortBench()) }
}
if want("alloc") {
    timedReport("alloc") { allocBench() }
}
if want("json") {
    timedReport("json") { jsonBench() }
}
if want("msgpack") {
    timedReport("msgpack") { msgpackBench() }
}
if want("dot") {
    timedReport("dot") { dotBench() }
}
if want("lru") {
    timedReport("lru") { lruBench() }
}
if want("ed25519") {
    let (cs, ms) = ed25519Bench()
    benchReport("ed25519", ms, cs)
}
if want("base64") {
    timedReport("base64") { base64Bench() }
}
if want("html") {
    timedReport("html") { htmlBench() }
}
if want("hmac") {
    let (cs, ms) = hmacBench()
    benchReport("hmac", ms, cs)
}
if want("matmul") {
    timedReport("matmul") { matmulBench() }
}
if want("aesgcm") {
    let (cs, ms) = aesGcmBench()
    benchReport("aesgcm", ms, cs)
}
if want("url") {
    timedReport("url") { urlBench() }
}
if want("datetime") {
    timedReport("datetime") { datetimeBench() }
}
if want("bigint") {
    timedReport("bigint") { bigintBench() }
}
if want("jsonschema") {
    timedReport("jsonschema") { jsonschemaBench() }
}
if want("ndjson") {
    let path = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "data/events.ndjson"
    let t = Date()
    let r = await ndjsonBench(path)
    benchReport("ndjson", benchMs(t), r)
}
if want("spawn") {
    let t = Date()
    let r = await spawnBench()
    benchReport("spawn", benchMs(t), String(r))
}
