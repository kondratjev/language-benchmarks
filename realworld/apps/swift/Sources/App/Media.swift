import Foundation
import Hummingbird
import HummingbirdRouter
import NIOCore
import PostgresNIO
import SotoS3

// MARK: - Shared helpers (used by Csv.swift too; same module)

/// Env lookup mirroring Go `envOr` (empty string counts as unset).
func benchEnvOr(_ key: String, _ fallback: String) -> String {
    let value = ProcessInfo.processInfo.environment[key]
    return (value?.isEmpty == false) ? value! : fallback
}

/// Raw JSON response; caller controls exact body (Go `writeRaw` = no newline).
func benchRawJSON(_ status: HTTPResponse.Status, _ body: String) -> Response {
    var headers = HTTPFields()
    headers[.contentType] = "application/json"
    return Response(status: status, headers: headers, body: .init(byteBuffer: ByteBuffer(string: body)))
}

func benchError(_ status: HTTPResponse.Status, _ message: String) -> Response {
    benchRawJSON(status, "{\"error\":\"\(message)\"}")
}

/// Binary response with explicit content type (Go sets Content-Length too;
/// `ResponseBody` byteBuffer does that via Response init).
func benchBinary(_ status: HTTPResponse.Status, _ contentType: String, _ bytes: [UInt8]) -> Response {
    var headers = HTTPFields()
    headers[.contentType] = contentType
    return Response(status: status, headers: headers, body: .init(byteBuffer: ByteBuffer(bytes: bytes)))
}

/// Collect a request body into bytes. Hummingbird 2.27 has no multipart
/// support in-tree (no MultipartKit dep in hummingbird/Package.swift; only
/// MediaType.multipart constants), so bodies are collected via
/// `RequestBody.collect(upTo:)` (HummingbirdCore Request.swift:80 /
/// NIOCore AsyncAwaitSupport collect) and parsed by `parseMultipart` below.
func benchCollect(_ request: Request, upTo maxBytes: Int) async throws -> [UInt8] {
    let buffer = try await request.body.collect(upTo: maxBytes)
    return [UInt8](buffer.readableBytesView)
}

// MARK: - Minimal multipart/form-data parser

struct MultipartPart {
    let name: String?
    let filename: String?
    let data: [UInt8]
}

/// Parse a multipart body. Delimiters are CRLF-anchored per RFC 2046:
/// `--boundary` at start, `\r\n--boundary` between parts, `--boundary--` end.
func parseMultipart(bytes: [UInt8], contentType: String?) -> [MultipartPart]? {
    guard let contentType,
          let boundaryPart = contentType.split(separator: ";").map({ $0.trimmingCharacters(in: .whitespaces) }).first(where: { $0.hasPrefix("boundary=") }),
          boundaryPart.count > "boundary=".count
    else { return nil }
    var boundary = String(boundaryPart.dropFirst("boundary=".count))
    if boundary.hasPrefix("\"") && boundary.hasSuffix("\"") && boundary.count >= 2 {
        boundary = String(boundary.dropFirst().dropLast())
    }
    let dash = Array(("--" + boundary).utf8)
    let crlfDash = Array("\r\n".utf8) + dash

    func find(_ needle: [UInt8], from start: Int) -> Int? {
        guard !needle.isEmpty, start + needle.count <= bytes.count else { return nil }
        var i = start
        let last = bytes.count - needle.count
        while i <= last {
            if bytes[i] == needle[0] {
                var matched = true
                for j in 1..<needle.count where bytes[i + j] != needle[j] { matched = false; break }
                if matched { return i }
            }
            i += 1
        }
        return nil
    }
    func hasPrefix(_ prefix: [UInt8], at pos: Int) -> Bool {
        bytes.count - pos >= prefix.count && [UInt8](bytes[pos..<(pos + prefix.count)]) == prefix
    }

    guard var pos = find(dash, from: 0) else { return nil }
    var parts: [MultipartPart] = []
    while true {
        pos += dash.count
        if hasPrefix(Array("--".utf8), at: pos) { break } // closing delimiter
        if hasPrefix(Array("\r\n".utf8), at: pos) {
            pos += 2
        } else if pos < bytes.count && bytes[pos] == 0x0A {
            pos += 1
        } else {
            return nil
        }
        // Part headers up to blank line.
        var headerEnd: Int? = nil
        var bodyStart: Int? = nil
        let headerTerminator = Array("\r\n\r\n".utf8)
        if let idx = find(headerTerminator, from: pos) {
            headerEnd = idx
            bodyStart = idx + headerTerminator.count
        } else if let idx = find(Array("\n\n".utf8), from: pos) {
            headerEnd = idx
            bodyStart = idx + 2
        }
        guard let hEnd = headerEnd, let bStart = bodyStart else { return nil }

        var name: String? = nil
        var filename: String? = nil
        let headerText = String(decoding: bytes[pos..<hEnd], as: UTF8.self)
        for line in headerText.components(separatedBy: "\r\n") {
            let lower = line.lowercased()
            guard lower.hasPrefix("content-disposition:") else { continue }
            for piece in line.split(separator: ";") {
                let trimmed = String(piece).trimmingCharacters(in: .whitespaces)
                func paramValue(_ key: String) -> String? {
                    guard trimmed.lowercased().hasPrefix(key + "=") else { return nil }
                    var value = String(trimmed.dropFirst(key.count + 1))
                    if value.hasPrefix("\"") && value.hasSuffix("\"") && value.count >= 2 {
                        value = String(value.dropFirst().dropLast())
                    }
                    return value
                }
                if let v = paramValue("name") { name = v }
                if let v = paramValue("filename") { filename = v }
            }
        }

        guard let bodyEnd = find(crlfDash, from: bStart) else { return nil }
        parts.append(MultipartPart(name: name, filename: filename, data: [UInt8](bytes[bStart..<bodyEnd])))
        pos = bodyEnd + 2 // at the dashes of the next delimiter
    }
    return parts
}

// MARK: - Static fixture + S3 client (namespace; main.swift calls MediaHandlers.ensureStaticFile())

enum MediaHandlers {
    static let uploadDir = "/tmp/upload"
    static let staticPath = "/tmp/static.bin"
    static let staticSize = 256 * 1024
    static let mediaBodyLimit = 4 * 1024 * 1024

    static func ensureStaticFile() {
        let fm = FileManager.default
        guard !fm.fileExists(atPath: staticPath) else { return }
        var bytes = [UInt8](repeating: 0, count: staticSize)
        for i in 0..<staticSize { bytes[i] = UInt8((i * 31 + 7) & 0xFF) }
        try? fm.createDirectory(atPath: "/tmp", withIntermediateDirectories: true)
        try? Data(bytes).write(to: URL(fileURLWithPath: staticPath))
    }

    static func ensureUploadDir() {
        try? FileManager.default.createDirectory(atPath: uploadDir, withIntermediateDirectories: true)
    }

    /// Shared Soto S3 client. Path-style is automatic for non-AWS endpoints:
    /// S3Middleware (soto-core Middleware/S3Middleware.swift,
    /// handleVirtualAddressFixup) only rewrites to virtual-hosted style when
    /// the host ends with the AWS dns suffix or `.s3ForceVirtualHost` is set;
    /// for `bench-s3:9000` it keeps `/<bucket>/<key>` path style — the MinIO
    /// equivalent of Go `UsePathStyle = true`. Do NOT add that option.
    /// Credentials via CredentialProviderFactory.static (soto-core
    /// Credential/CredentialProvider.swift), AWSClient init with default
    /// httpClient (soto-core AWSClient.swift:106); the client is a static
    /// let so its deinit shutdown assert never fires.
    static let s3Bucket = benchEnvOr("S3_BUCKET", "bench")
    static let s3: S3 = {
        let client = AWSClient(
            credentialProvider: .static(
                accessKeyId: benchEnvOr("S3_ACCESS_KEY", "minioadmin"),
                secretAccessKey: benchEnvOr("S3_SECRET_KEY", "minioadmin")
            )
        )
        return S3(
            client: client,
            region: .init(rawValue: benchEnvOr("S3_REGION", "us-east-1")),
            endpoint: benchEnvOr("S3_ENDPOINT", "http://bench-s3:9000")
        )
    }()
}

// MARK: - Routes

struct MediaController: RouterController {
    typealias Context = BasicRouterRequestContext
    let state: AppState

    var body: some RouterMiddleware<Context> {
        Post("upload") { request, _ in try await self.handleUpload(request) }
        Post("media") { request, _ in try await self.handleCreateMedia(request) }
        Get("media/read") { _, _ in try await self.handleReadMedia() }
        Get("static.bin") { _, _ in self.handleStaticFile() }
    }

    // POST /upload — multipart, 2 file parts -> slot files, truncating, no fsync.
    // (`state.nextUploadSlot(2)` per the Swift batch spec; Go uses 64 slots.)
    func handleUpload(_ request: Request) async throws -> Response {
        let body: [UInt8]
        do {
            body = try await benchCollect(request, upTo: 64 << 20)
        } catch {
            return benchError(.badRequest, "bad request")
        }
        guard let parts = parseMultipart(bytes: body, contentType: request.headers[.contentType]) else {
            return benchError(.badRequest, "bad request")
        }
        let slot = state.nextUploadSlot(2)
        MediaHandlers.ensureUploadDir()
        var fileIndex = 0
        var totalBytes = 0
        for part in parts where part.filename != nil {
            if fileIndex < 2 {
                let path = "\(MediaHandlers.uploadDir)/\(slot)-file\(fileIndex + 1).bin"
                do {
                    try Data(part.data).write(to: URL(fileURLWithPath: path)) // truncates; no fsync
                } catch {
                    return benchError(.internalServerError, "io error")
                }
            }
            fileIndex += 1
            totalBytes += part.data.count
        }
        if fileIndex == 0 {
            return benchError(.badRequest, "bad request")
        }
        return benchRawJSON(.ok, "{\"ok\":true,\"files\":\(fileIndex),\"bytes\":\(totalBytes)}\n")
    }

    // POST /media — raw body capped at 4 MiB (Go io.LimitReader truncates) -> S3 PUT -> INSERT.
    func handleCreateMedia(_ request: Request) async throws -> Response {
        var body: [UInt8] = []
        body.reserveCapacity(MediaHandlers.mediaBodyLimit)
        do {
            for try await fragment in request.body {
                if body.count >= MediaHandlers.mediaBodyLimit { break }
                let view = fragment.readableBytesView
                let take = min(view.count, MediaHandlers.mediaBodyLimit - body.count)
                body.append(contentsOf: view.prefix(take))
            }
        } catch {
            return benchError(.badRequest, "bad request")
        }
        let pid = ProcessInfo.processInfo.processIdentifier
        let key = "media-\(pid)-\(state.instanceNonce)-\(state.nextMediaCounter()).bin"
        do {
            _ = try await MediaHandlers.s3.putObject(
                .init(body: .init(bytes: body), bucket: MediaHandlers.s3Bucket, key: key)
            )
        } catch {
            return benchError(.internalServerError, "s3 error")
        }
        do {
            let sequence = try await state.postgres.query(
                "INSERT INTO media(object_key, bytes) VALUES (\(key), \(Int64(body.count)))"
            )
            for try await _ in sequence {}
        } catch {
            return benchError(.internalServerError, "db error")
        }
        return benchRawJSON(.ok, "{\"ok\":true,\"bytes\":\(body.count)}\n")
    }

    // GET /media/read — S3 GET fixture object.
    func handleReadMedia() async throws -> Response {
        let output: S3.GetObjectOutput
        do {
            output = try await MediaHandlers.s3.getObject(
                .init(bucket: MediaHandlers.s3Bucket, key: "media-fixture.bin")
            )
        } catch {
            return benchError(.internalServerError, "s3 error")
        }
        let data: [UInt8]
        do {
            let buffer = try await output.body.collect(upTo: 64 << 20)
            data = [UInt8](buffer.readableBytesView)
        } catch {
            return benchError(.internalServerError, "s3 error")
        }
        return benchBinary(.ok, "application/octet-stream", data)
    }

    // GET /static.bin — stream the fixture from disk on every request.
    func handleStaticFile() -> Response {
        MediaHandlers.ensureStaticFile()
        guard let handle = FileHandle(forReadingAtPath: MediaHandlers.staticPath) else {
            return benchError(.internalServerError, "static unavailable")
        }
        var headers = HTTPFields()
        headers[.contentType] = "application/octet-stream"
        return Response(
            status: .ok,
            headers: headers,
            body: .init(contentLength: MediaHandlers.staticSize) { writer in
                defer { try? handle.close() }
                while let chunk = try handle.read(upToCount: 64 * 1024), !chunk.isEmpty {
                    try await writer.write(ByteBuffer(bytes: [UInt8](chunk)))
                }
                try await writer.finish(nil)
            }
        )
    }
}
