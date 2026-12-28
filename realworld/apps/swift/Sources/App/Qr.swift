import Foundation
import Hummingbird
import HummingbirdRouter

// QR Code v2-M (25x25, mask 0), payload "https://example.com/bench",
// encoded as a 1-bit grayscale PNG. Faithful port of Go qr.go; the PNG
// bytes are cached after the first build.
//
// zlib note: compress-nio is only a transitive checkout (not a direct App
// dependency in Package.swift) and Foundation's Compression framework is
// Apple-only, so the IDAT zlib stream is written by hand with DEFLATE
// *stored* blocks (header 0x78 0x01, one final stored block, Adler-32).
// That is a valid zlib stream inflating to the identical filter-0
// scanlines; the decoded pixels are identical to Go's zlib level-1
// output (Go's compress/zlib bytes would differ anyway).

struct QrController: RouterController {
    typealias Context = BasicRouterRequestContext
    let state: AppState

    private static let qrPx = 396 // 33 modules * 12 px
    private static let qrRowBytes = (qrPx + 7) / 8 // 50
    private static let qrStride = 1 + qrRowBytes // 51 (plus filter byte)
    private static let qrScale = 12
    private static let qrPayload = "https://example.com/bench"

    /// PNG bytes, built once (matches QrHandlers.png caching in Ruby).
    private static let png: [UInt8] = buildPNG()

    var body: some RouterMiddleware<Context> {
        Get("qr") { _, _ in
            benchBinary(.ok, "image/png", Self.png)
        }
    }

    // MARK: - GF(256) Reed-Solomon (port of qrGfMul/qrDivisor/qrRemainder)

    private static func gfMul(_ x: UInt8, _ y: UInt8) -> UInt8 {
        var z = 0
        for i in stride(from: 7, through: 0, by: -1) {
            z = (z << 1) ^ ((z >> 7) * 0x11d)
            if y & UInt8(1 << UInt(i)) != 0 {
                z ^= Int(x)
            }
        }
        return UInt8(truncatingIfNeeded: z)
    }

    private static func qrDivisor() -> [UInt8] {
        var res = [UInt8](repeating: 0, count: 16)
        res[15] = 1
        var root: UInt8 = 1
        for _ in 0..<16 {
            for j in 0..<16 {
                res[j] = gfMul(res[j], root)
                if j + 1 < 16 {
                    res[j] ^= res[j + 1]
                }
            }
            root = gfMul(root, 2)
        }
        return res
    }

    private static func qrRemainder(data: [UInt8], divisor: [UInt8]) -> [UInt8] {
        var res = [UInt8](repeating: 0, count: 16)
        for b in data {
            let factor = b ^ res[0]
            for i in 0..<15 {
                res[i] = res[i + 1]
            }
            res[15] = 0
            for i in 0..<16 {
                res[i] ^= gfMul(divisor[i], factor)
            }
        }
        return res
    }

    private static func qrCodewords(payload: [UInt8]) -> [UInt8] {
        var bits = [UInt8](repeating: 0, count: 224)
        var blen = 0
        func appendBits(_ v: Int, _ n: Int) {
            for k in stride(from: n - 1, through: 0, by: -1) {
                bits[blen] = UInt8((v >> UInt(k)) & 1)
                blen += 1
            }
        }
        appendBits(0x4, 4)
        appendBits(payload.count, 8)
        for b in payload {
            appendBits(Int(b), 8)
        }
        var t = 0
        while t < 4 && blen < 224 {
            bits[blen] = 0
            blen += 1
            t += 1
        }
        while blen % 8 != 0 {
            bits[blen] = 0
            blen += 1
        }
        var dc = [UInt8](repeating: 0, count: 28)
        let full = blen / 8
        for i in 0..<full {
            var v: UInt8 = 0
            for j in 0..<8 {
                v = (v << 1) | bits[i * 8 + j]
            }
            dc[i] = v
        }
        let pads: [UInt8] = [0xec, 0x11]
        for pos in full..<28 {
            dc[pos] = pads[(pos - full) % 2]
        }
        var out = [UInt8](repeating: 0, count: 44)
        out.replaceSubrange(0..<28, with: dc)
        let rem = qrRemainder(data: dc, divisor: qrDivisor())
        out.replaceSubrange(28..<44, with: rem)
        return out
    }

    // MARK: - Matrix builder (port of qrBuilder/buildQrMatrix)

    private struct QrBuilder {
        var modules = [[Bool]](repeating: [Bool](repeating: false, count: 25), count: 25)
        var isFunc = [[Bool]](repeating: [Bool](repeating: false, count: 25), count: 25)

        mutating func setFunc(_ x: Int, _ y: Int, _ dark: Bool) {
            guard x >= 0, y >= 0, x < 25, y < 25 else { return }
            modules[y][x] = dark
            isFunc[y][x] = true
        }

        mutating func finder(_ cx: Int, _ cy: Int) {
            for dy in -4...4 {
                for dx in -4...4 {
                    let dist = max(abs(dx), abs(dy))
                    setFunc(cx + dx, cy + dy, dist != 2 && dist != 4)
                }
            }
        }

        mutating func alignment(_ cx: Int, _ cy: Int) {
            for dy in -2...2 {
                for dx in -2...2 {
                    let dist = max(abs(dx), abs(dy))
                    setFunc(cx + dx, cy + dy, dist != 1)
                }
            }
        }

        mutating func format(mask: Int) {
            var rem = mask
            for _ in 0..<10 {
                rem = (rem << 1) ^ ((rem >> 9) * 0x537)
            }
            let bits = ((mask << 10) | rem) ^ 0x5412
            func bit(_ i: Int) -> Bool { (bits >> UInt(i)) & 1 != 0 }
            for i in 0..<6 {
                setFunc(8, i, bit(i))
            }
            setFunc(8, 7, bit(6))
            setFunc(8, 8, bit(7))
            setFunc(7, 8, bit(8))
            for i in 9..<15 {
                setFunc(14 - i, 8, bit(i))
            }
            for i in 0..<8 {
                setFunc(24 - i, 8, bit(i))
            }
            for i in 8..<15 {
                setFunc(8, 25 - 15 + i, bit(i))
            }
            setFunc(8, 25 - 8, true)
        }
    }

    private static func buildQrMatrix(payload: [UInt8]) -> [[Bool]] {
        let n = 25
        var q = QrBuilder()
        for i in 0..<n {
            let even = i % 2 == 0
            q.setFunc(6, i, even)
            q.setFunc(i, 6, even)
        }
        q.finder(3, 3)
        q.finder(21, 3)
        q.finder(3, 21)
        q.alignment(18, 18)
        q.format(mask: 0)

        let cws = qrCodewords(payload: payload)
        var bitStream = [UInt8](repeating: 0, count: 352)
        var bpos = 0
        for b in cws {
            for k in stride(from: 7, through: 0, by: -1) {
                bitStream[bpos] = (b >> UInt(k)) & 1
                bpos += 1
            }
        }
        var idx = 0
        var right = 24
        while right >= 1 {
            if right == 6 { right = 5 }
            for vert in 0..<n {
                for j in 0..<2 {
                    let x = right - j
                    let upward = ((right + 1) & 2) == 0
                    let y = upward ? n - 1 - vert : vert
                    if !q.isFunc[y][x] && idx < 352 {
                        q.modules[y][x] = bitStream[idx] == 1
                        idx += 1
                    }
                }
            }
            right -= 2
        }
        for y in 0..<n {
            for x in 0..<n {
                if !q.isFunc[y][x] && (x + y) % 2 == 0 {
                    q.modules[y][x] = !q.modules[y][x]
                }
            }
        }
        q.format(mask: 0)
        return q.modules
    }

    // MARK: - PNG encoding

    private static func be32(_ v: UInt32) -> [UInt8] {
        [UInt8((v >> 24) & 0xFF), UInt8((v >> 16) & 0xFF), UInt8((v >> 8) & 0xFF), UInt8(v & 0xFF)]
    }

    private static let crcTable: [UInt32] = {
        var table = [UInt32](repeating: 0, count: 256)
        for n in 0..<256 {
            var c = UInt32(n)
            for _ in 0..<8 {
                c = (c & 1) != 0 ? (0xEDB88320 ^ (c >> 1)) : (c >> 1)
            }
            table[n] = c
        }
        return table
    }()

    private static func crc32(_ bytes: [UInt8]) -> UInt32 {
        var c: UInt32 = 0xFFFFFFFF
        for b in bytes {
            c = crcTable[Int((c ^ UInt32(b)) & 0xFF)] ^ (c >> 8)
        }
        return c ^ 0xFFFFFFFF
    }

    private static func chunk(_ type: [UInt8], _ data: [UInt8]) -> [UInt8] {
        var out = be32(UInt32(data.count))
        out += type
        out += data
        out += be32(crc32(type + data))
        return out
    }

    /// zlib stream with DEFLATE stored blocks (valid at any level header;
    /// 0x78 0x01 = fastest/no/low compression flag, FCHECK valid).
    private static func zlibStored(_ raw: [UInt8]) -> [UInt8] {
        var out: [UInt8] = [0x78, 0x01]
        var offset = 0
        while true {
            let blockLen = min(raw.count - offset, 65535)
            let isFinal: UInt8 = offset + blockLen >= raw.count ? 0x01 : 0x00
            out.append(isFinal) // BFINAL in bit 0, BTYPE=00, rest padding
            let len = UInt16(blockLen)
            out.append(UInt8(len & 0xFF))
            out.append(UInt8(len >> 8))
            let nlen = ~len
            out.append(UInt8(nlen & 0xFF))
            out.append(UInt8(nlen >> 8))
            out += raw[offset..<(offset + blockLen)]
            offset += blockLen
            if isFinal == 1 { break }
        }
        // Adler-32, big-endian.
        var a: UInt32 = 1
        var b: UInt32 = 0
        for byte in raw {
            a = (a + UInt32(byte)) % 65521
            b = (b + a) % 65521
        }
        out += be32((b << 16) | a)
        return out
    }

    private static func buildPNG() -> [UInt8] {
        let bmp = buildQrMatrix(payload: [UInt8](qrPayload.utf8))
        let tail = qrRowBytes * 8 - qrPx
        var white = [UInt8](repeating: 0xFF, count: qrRowBytes)
        white[qrRowBytes - 1] = UInt8(0xFF) << UInt(tail)
        var raw = [UInt8]()
        raw.reserveCapacity(qrStride * qrPx)
        for mr in 0..<33 {
            var row = white
            let mi = mr - 4
            if mi >= 0 && mi < 25 {
                for mx in 0..<25 where bmp[mi][mx] {
                    let base = (mx + 4) * qrScale
                    for x in base..<(base + qrScale) {
                        row[x >> 3] &= ~(UInt8(0x80) >> UInt(x & 7))
                    }
                }
            }
            for _ in 0..<qrScale {
                raw.append(0) // filter: none
                raw += row
            }
        }
        let ihdrData: [UInt8] = [0, 0, 1, 0x8C, 0, 0, 1, 0x8C, 1, 0, 0, 0, 0]
        var png: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A] // \x89PNG\r\n\x1a\n
        png += chunk([UInt8]("IHDR".utf8), ihdrData)
        png += chunk([UInt8]("IDAT".utf8), zlibStored(raw))
        png += chunk([UInt8]("IEND".utf8), [])
        return png
    }
}
