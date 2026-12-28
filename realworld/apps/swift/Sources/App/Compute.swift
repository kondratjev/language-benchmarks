import AsyncHTTPClient
import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import Crypto
import CompressNIO
import Hummingbird
import HummingbirdRouter

// Mirror Go compute.go/nested.go/delay.go/media.go: successes via writeJSON
// (trailing "\n"), errors via writeRaw (no newline).

private func rawResponse(_ status: HTTPResponse.Status, _ body: String) -> Response {
    Response(
        status: status,
        headers: [.contentType: "application/json"],
        body: ResponseBody(byteBuffer: ByteBuffer(string: body))
    )
}

/// Reads the request body up to `limit` bytes, truncating like Go's
/// io.LimitReader instead of throwing past the limit.
private func collectBody(_ body: RequestBody, upTo limit: Int) async throws -> ByteBuffer {
    var buffer = ByteBuffer()
    buffer.reserveCapacity(min(limit, 64 * 1024))
    for try await chunk in body {
        let room = limit - buffer.readableBytes
        if room <= 0 {
            break
        }
        if chunk.readableBytes <= room {
            var writableChunk = chunk
            buffer.writeBuffer(&writableChunk)
        } else {
            buffer.writeBytes(chunk.readableBytesView.prefix(room))
        }
    }
    return buffer
}

private struct ParseItem: Decodable {
    // Optional so a missing "value" sums as 0, matching Go/Ruby; a non-numeric
    // "value" still fails decoding, matching Go's Unmarshal error.
    var value: Int64?
}

private struct SlowResponse: Decodable {
    var value: Int
}

private func fetchSlowValue(_ base: String, _ name: String) async throws -> Int {
    let response = try await HTTPClient.shared.execute(.GET, url: "\(base)/\(name)").get()
    guard let body = response.body else { throw URLError(.badURL) }
    return try JSONDecoder().decode(
        SlowResponse.self,
        from: Data(body.readableBytesView)
    ).value
}

private func nestedAppend(_ s: inout String, depth: Int, acc: Int) {
    s.append("{\"v\":\(depth * 1000 + acc)")
    if depth < 6 {
        s.append(",\"c\":[")
        for i in 0..<4 {
            if i > 0 {
                s.append(",")
            }
            nestedAppend(&s, depth: depth + 1, acc: acc * 4 + i)
        }
        s.append("]")
    }
    s.append("}")
}

private enum StreamChunkData {
    static let buffer: ByteBuffer = {
        var buffer = ByteBuffer()
        var bytes: [UInt8] = []
        bytes.reserveCapacity(64 * 1024)
        for i in 0..<(64 * 1024) {
            bytes.append(UInt8((i * 31 + 7) & 0xff))
        }
        buffer.writeBytes(bytes)
        return buffer
    }()
}

struct ComputeController: RouterController {
    typealias Context = BasicRouterRequestContext

    let state: AppState

    init(state: AppState) {
        self.state = state
    }

    var body: some RouterMiddleware<Context> {
        Post("parse") { request, _ in
            let buffer: ByteBuffer
            do {
                buffer = try await collectBody(request.body, upTo: 4 << 20)
            } catch {
                return rawResponse(.badRequest, "{\"error\":\"bad request\"}")
            }
            let items: [ParseItem]
            do {
                items = try JSONDecoder().decode(
                    [ParseItem].self,
                    from: Data([UInt8](buffer.readableBytesView))
                )
            } catch {
                return rawResponse(.badRequest, "{\"error\":\"bad request\"}")
            }
            let sum = items.reduce(Int64(0)) { $0 + ($1.value ?? 0) }
            return rawResponse(.ok, "{\"count\":\(items.count),\"sum\":\(sum)}\n")
        }

        Get("large-json") { request, _ in
            var json = "["
            json.reserveCapacity(175452)
            for i in 0..<2000 {
                if i > 0 {
                    json.append(",")
                }
                json.append(
                    "{\"id\":\(i),\"name\":\"user-\(i)\",\"email\":\"user-\(i)@example.com\","
                        + "\"active\":\(i % 2 == 0),\"score\":\((i * 37) % 1000)}"
                )
            }
            json.append("]\n")

            if request.headers[.acceptEncoding]?.contains("gzip") == true {
                var plain = ByteBuffer(string: json)
                let config = ZlibConfiguration(compressionLevel: .compressionLevel6)
                if let compressed = try? plain.compress(with: .gzip(configuration: config)) {
                    return Response(
                        status: .ok,
                        headers: [
                            .contentType: "application/json",
                            .contentEncoding: "gzip",
                        ],
                        body: ResponseBody(byteBuffer: compressed)
                    )
                }
                // Compression failed: fall through to the plain body.
            }
            return rawResponse(.ok, json)
        }

        Get("nested") { _, _ in
            var json = ""
            json.reserveCapacity(68354)
            nestedAppend(&json, depth: 0, acc: 0)
            json.append("\n")
            return rawResponse(.ok, json)
        }

        Get("aggregate") { _, _ in
            var base = ProcessInfo.processInfo.environment["SLOW_BASE"]
                ?? "http://bench-slow:9000"
            while base.hasSuffix("/") {
                base.removeLast()
            }
            let slowBase = base
            do {
                async let a = fetchSlowValue(slowBase, "a")
                async let b = fetchSlowValue(slowBase, "b")
                async let c = fetchSlowValue(slowBase, "c")
                let sum = try await (a, b, c)
                return rawResponse(.ok, "{\"ok\":true,\"sum\":\(sum.0 + sum.1 + sum.2)}\n")
            } catch {
                return rawResponse(.badGateway, "{\"error\":\"upstream error\"}")
            }
        }

        Post("hash") { request, _ in
            let buffer: ByteBuffer
            do {
                buffer = try await collectBody(request.body, upTo: 8 << 20)
            } catch {
                return rawResponse(.badRequest, "{\"error\":\"bad request\"}")
            }
            let digest = SHA256.hash(data: [UInt8](buffer.readableBytesView))
            let hex = digest.map { String(format: "%02x", $0) }.joined()
            return rawResponse(
                .ok,
                "{\"sha256\":\"\(hex)\",\"bytes\":\(buffer.readableBytes)}\n"
            )
        }

        Get("stream") { _, _ in
            let chunk = StreamChunkData.buffer
            let body = ResponseBody(contentLength: 64 * 1024 * 16) { writer in
                for _ in 0..<16 {
                    try await writer.write(chunk)
                }
                try await writer.finish(nil)
            }
            return Response(
                status: .ok,
                headers: [.contentType: "application/octet-stream"],
                body: body
            )
        }

        Get("delay") { request, _ in
            var ms = 10
            if let raw = request.uri.queryParameters["ms"],
               let parsed = Int(String(raw)) {
                ms = parsed
            }
            ms = max(0, min(1000, ms))
            if ms > 0 {
                try? await Task.sleep(for: .milliseconds(ms))
            }
            return rawResponse(.ok, "{\"ms\":\(ms)}\n")
        }
    }
}
