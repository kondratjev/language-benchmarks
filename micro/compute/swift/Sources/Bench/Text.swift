import Foundation
import JSONSchema
import SwiftMsgpack

private struct Meta: Codable {
    let region: String
    let level: Int
    let notes: [String]
}

private struct Payload: Codable {
    let id: Int
    let name: String
    let active: Bool
    let score: Double
    let tags: [String]
    let meta: Meta
    let values: [Int]
}

private let PAYLOAD =
    "{\"id\":12345,\"name\":\"benchmark-user\",\"active\":true,\"score\":98.5,\"tags\":[\"alpha\",\"beta\",\"gamma\"],\"meta\":{\"region\":\"eu-west-1\",\"level\":7,\"notes\":[\"one\",\"two\",\"three\"]},\"values\":[1,2,3,4,5,6,7,8,9,10]}"

private let REGEX_INPUTS = [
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
]

private let URL_TARGETS = [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
]

private let FORM_BODIES = [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
]

func regexBench() -> Int {
    let pattern = try! NSRegularExpression(pattern: "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")
    var matches = 0
    for _ in 0..<100_000 {
        for s in REGEX_INPUTS {
            if pattern.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil {
                matches += 1
            }
        }
    }
    return matches
}

func jsonBench() -> Int {
    let data = Data(PAYLOAD.utf8)
    let decoder = JSONDecoder()
    let encoder = JSONEncoder()
    var acc = 0
    for _ in 0..<100_000 {
        let v = try! decoder.decode(Payload.self, from: data)
        let s = try! encoder.encode(v)
        acc += s.count + v.meta.level
    }
    return acc
}

func msgpackBench() -> Int {
    let payload = Payload(
        id: 12345,
        name: "benchmark-user",
        active: true,
        score: 98.5,
        tags: ["alpha", "beta", "gamma"],
        meta: Meta(region: "eu-west-1", level: 7, notes: ["one", "two", "three"]),
        values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    )
    let encoder = MsgPackEncoder()
    let decoder = MsgPackDecoder()
    let seed = try! encoder.encode(payload)
    var acc = 0
    for _ in 0..<200_000 {
        let v = try! decoder.decode(Payload.self, from: seed)
        let b = try! encoder.encode(v)
        acc += b.count + v.id + v.meta.level + v.values.reduce(0, +)
    }
    return acc
}

private struct NdEvent: Decodable {
    let id: Int
    let status: Int
    let latency_ms: Double
    let ok: Bool
}

func ndjsonBench(_ path: String) async -> String {
    let handle = try! FileHandle(forReadingFrom: URL(fileURLWithPath: path))
    defer { try? handle.close() }
    let decoder = JSONDecoder()
    var matched = 0
    var idSum = 0
    var latSum = 0
    var buffer: [UInt8] = []
    buffer.reserveCapacity(65536)
    var start = 0
    func handleLine(_ line: ArraySlice<UInt8>) {
        if line.isEmpty { return }
        let ev = try! decoder.decode(NdEvent.self, from: Data(line))
        if ev.ok && ev.status < 500 {
            matched += 1
            idSum += ev.id
            latSum += Int((ev.latency_ms * 100).rounded())
        }
    }
    while true {
        let chunk = handle.readData(ofLength: 65536)
        if chunk.isEmpty { break }
        buffer.append(contentsOf: chunk)
        while let rel = buffer[start...].firstIndex(of: 10) {
            handleLine(buffer[start..<rel])
            start = rel + 1
        }
        if start > 0 {
            buffer.removeFirst(start)
            start = 0
        }
    }
    handleLine(buffer[start...])
    return "\(matched):\(idSum):\(latSum)"
}

func base64Bench() -> Int {
    var bytes = [UInt8](repeating: 0, count: 65536)
    for i in 0..<65536 { bytes[i] = UInt8((i * 31 + 7) & 0xff) }
    let buf = Data(bytes)
    var acc = 0
    for _ in 0..<200 {
        let enc = buf.base64EncodedString()
        let dec = Data(base64Encoded: enc)!
        let decBytes = [UInt8](dec)
        if decBytes.count != bytes.count || decBytes[0] != bytes[0] || decBytes[decBytes.count - 1] != bytes[bytes.count - 1] {
            fatalError("base64 failed")
        }
        let encBytes = [UInt8](enc.utf8)
        acc += encBytes.count + Int(encBytes[0]) + Int(encBytes[encBytes.count - 1]) + Int(decBytes[0]) + Int(decBytes[decBytes.count - 1])
    }
    return acc
}

private func fnv1aLocal(_ buf: ArraySlice<UInt8>) -> Int {
    var h: UInt32 = 2166136261
    for b in buf {
        h ^= UInt32(b)
        h &*= 16777619
    }
    return Int(h)
}

func htmlBench() -> Int {
    let pattern: [UInt8] = [
        97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178,
        208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32,
    ]
    var input = [UInt8](repeating: 0, count: 65536)
    for i in 0..<65536 { input[i] = pattern[i % 32] }
    var out = [UInt8](repeating: 0, count: 65536 * 2)
    let bAmp: [UInt8] = [38, 97, 109, 112, 59]
    let bLt: [UInt8] = [38, 108, 116, 59]
    let bGt: [UInt8] = [38, 103, 116, 59]
    let bQuot: [UInt8] = [38, 113, 117, 111, 116, 59]
    let bApos: [UInt8] = [38, 35, 51, 57, 59]
    var len = 0
    for _ in 0..<1000 {
        // Fatal UTF-8 validation, like TextDecoder("utf-8", {fatal:true}).
        guard String(validating: input, as: UTF8.self) != nil else { fatalError("invalid utf8") }
        len = 0
        for b in input {
            switch b {
            case 38:
                out.replaceSubrange(len..<(len + 5), with: bAmp)
                len += 5
            case 60:
                out.replaceSubrange(len..<(len + 4), with: bLt)
                len += 4
            case 62:
                out.replaceSubrange(len..<(len + 4), with: bGt)
                len += 4
            case 34:
                out.replaceSubrange(len..<(len + 6), with: bQuot)
                len += 6
            case 39:
                out.replaceSubrange(len..<(len + 5), with: bApos)
                len += 5
            default:
                out[len] = b
                len += 1
            }
        }
    }
    return fnv1aLocal(out[0..<len])
}

// Byte length of a form-urlencoded component after decoding: '+' -> space,
// %XX -> one byte. Applied to the RAW query so a decoded %2B stays '+'.
private func formDecodedLength(_ raw: [UInt8]) -> Int {
    var count = 0
    var i = 0
    while i < raw.count {
        if raw[i] == 0x25, i + 2 < raw.count { // '%'
            i += 3
        } else {
            i += 1
        }
        count += 1
    }
    return count
}

private func formPairsLength(_ raw: String) -> Int {
    var acc = 0
    for pair in raw.split(separator: "&", omittingEmptySubsequences: false) {
        if let eq = pair.firstIndex(of: "=") {
            acc += formDecodedLength([UInt8](pair[..<eq].utf8))
            acc += formDecodedLength([UInt8](pair[pair.index(after: eq)...].utf8))
        } else {
            acc += formDecodedLength([UInt8](pair.utf8))
        }
    }
    return acc
}

func urlBench() -> Int {
    var acc = 0
    for _ in 0..<2000 {
        for target in URL_TARGETS {
            let c = URLComponents(string: target)!
            acc += c.scheme!.utf8.count + c.host!.utf8.count + (c.port ?? 0) + c.percentEncodedPath.utf8.count
            acc += formPairsLength(c.percentEncodedQuery ?? "")
        }
        for form in FORM_BODIES {
            acc += formPairsLength(form)
        }
    }
    return acc
}

func datetimeBench() -> Int {
    let fmt = DateFormatter()
    fmt.locale = Locale(identifier: "en_US_POSIX")
    fmt.timeZone = TimeZone(secondsFromGMT: 0)
    fmt.dateFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"
    var acc = 0
    for i in 0..<10000 {
        let epoch = 1700000000 + i * 10007
        let s = fmt.string(from: Date(timeIntervalSince1970: Double(epoch)))
        acc += Int(fmt.date(from: s)!.timeIntervalSince1970)
    }
    return acc
}

private let JSON_SCHEMA_DOC =
    "{\"type\":\"object\",\"required\":[\"id\",\"name\",\"score\",\"tags\",\"child\"],\"properties\":{\"id\":{\"type\":\"integer\",\"minimum\":0},\"name\":{\"type\":\"string\",\"pattern\":\"^[a-z][a-z0-9_-]*$\"},\"score\":{\"type\":\"number\",\"minimum\":0,\"maximum\":100},\"tags\":{\"type\":\"array\",\"items\":{\"type\":\"string\"},\"minItems\":1},\"child\":{\"type\":\"object\",\"required\":[\"flag\"],\"properties\":{\"flag\":{\"type\":\"boolean\"}}},\"note\":{\"type\":\"string\"}},\"additionalProperties\":false}"

func jsonschemaBench() -> Int {
    let schema = try! Schema(instance: JSON_SCHEMA_DOC)
    var valid = 0
    for i in 0..<2000 {
        var name = "user-\(i)"
        var score = i % 101
        var tags: String? = "[\"t\(i % 7)\"]"
        var flag = i % 2 == 0 ? "true" : "false"
        switch i % 5 {
        case 1: score = 150
        case 2: name = "BAD NAME"
        case 3: tags = nil
        case 4: flag = "\"yes\""
        default: break
        }
        var doc = "{\"id\":\(i),\"name\":\"\(name)\",\"score\":\(score)"
        if let tags { doc += ",\"tags\":\(tags)" }
        doc += ",\"child\":{\"flag\":\(flag)}}"
        if let result = try? schema.validate(instance: doc), result.isValid {
            valid += 1
        }
    }
    return valid
}
