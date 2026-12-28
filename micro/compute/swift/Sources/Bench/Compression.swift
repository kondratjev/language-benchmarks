import CBrotli
import CompressNIO
import NIOCore

let GZIP_BYTES = 65536
let GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n"

private let gzipIters = 200
private let brotliIters = 200

func gzipBench(_ input: [UInt8]) -> (acc: Int, size: Int, out: [UInt8]) {
    let config = ZlibConfiguration(compressionLevel: .compressionLevel6)
    let algorithm = CompressionAlgorithm.gzip(configuration: config)
    var acc = 0
    var size = 0
    var out = [UInt8]()
    for _ in 0..<gzipIters {
        var plain = ByteBuffer(bytes: input)
        let compressed = try! plain.compress(with: algorithm)
        var compCopy = compressed
        let decompressed = try! compCopy.decompress(with: algorithm)
        out = Array(decompressed.readableBytesView)
        acc += out.count
        size = compressed.readableBytes
    }
    return (acc, size, out)
}

func brotliBench(_ input: [UInt8]) -> (acc: Int, size: Int, out: [UInt8]) {
    var acc = 0
    var size = 0
    var out = [UInt8]()
    for _ in 0..<brotliIters {
        let cap = BrotliEncoderMaxCompressedSize(input.count)
        var encoded = [UInt8](repeating: 0, count: cap > 0 ? cap : input.count + 1024)
        // Allocated size pointers: inout &size inside nested buffer closures trips exclusivity.
        let encSizePtr = UnsafeMutablePointer<Int>.allocate(capacity: 1)
        encSizePtr.pointee = encoded.count
        var ok: Int32 = 0
        input.withUnsafeBufferPointer { ip in
            encoded.withUnsafeMutableBufferPointer { op in
                ok = BrotliEncoderCompress(
                    4, 22, BROTLI_MODE_GENERIC, input.count, ip.baseAddress, encSizePtr, op.baseAddress)
            }
        }
        let encSize = encSizePtr.pointee
        encSizePtr.deallocate()
        if ok == 0 {
            fatalError("brotli encode failed")
        }
        encoded.removeSubrange(encSize..<encoded.count)

        var decoded = [UInt8](repeating: 0, count: input.count)
        let decSizePtr = UnsafeMutablePointer<Int>.allocate(capacity: 1)
        decSizePtr.pointee = decoded.count
        var result: BrotliDecoderResult = BROTLI_DECODER_RESULT_ERROR
        encoded.withUnsafeBufferPointer { ep in
            decoded.withUnsafeMutableBufferPointer { dp in
                result = BrotliDecoderDecompress(encSize, ep.baseAddress, decSizePtr, dp.baseAddress)
            }
        }
        let decSize = decSizePtr.pointee
        decSizePtr.deallocate()
        if result != BROTLI_DECODER_RESULT_SUCCESS {
            fatalError("brotli decode failed")
        }
        decoded.removeSubrange(decSize..<decoded.count)
        out = decoded
        acc += out.count
        size = encSize
    }
    return (acc, size, out)
}
