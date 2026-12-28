import Foundation
import GRPCCore
import GRPCNIOTransportHTTP2

/// Mirror Go grpc.go: Subscribe ticks every 250ms, Unary id*31+n,
/// Upload counts chunks and sums n.
struct EventStreamService: Bench_Events_EventStream.SimpleServiceProtocol {
    func subscribe(
        request: Bench_Events_SubscribeRequest,
        response: RPCWriter<Bench_Events_TickEvent>,
        context: ServerContext
    ) async throws {
        var i: Int64 = 0
        while true {
            var tick = Bench_Events_TickEvent()
            tick.tick = i
            try await response.write(tick)
            i += 1
            try await Task.sleep(for: .milliseconds(250))
        }
    }

    func unary(
        request: Bench_Events_UnaryRequest,
        context: ServerContext
    ) async throws -> Bench_Events_UnaryResponse {
        var response = Bench_Events_UnaryResponse()
        response.id = request.id
        response.result = request.id * 31 + request.n
        return response
    }

    func upload(
        request: RPCAsyncSequence<Bench_Events_Chunk, any Error>,
        context: ServerContext
    ) async throws -> Bench_Events_UploadSummary {
        var count: Int64 = 0
        var sum: Int64 = 0
        for try await chunk in request {
            count += 1
            sum += chunk.n
        }
        var summary = Bench_Events_UploadSummary()
        summary.count = count
        summary.sum = sum
        return summary
    }
}

func serveGRPC() async throws {
    let transport = HTTP2ServerTransport.Posix(
        address: .ipv4(host: "0.0.0.0", port: 8001),
        transportSecurity: .plaintext
    )
    let server = GRPCServer(
        transport: transport,
        services: [EventStreamService()]
    )
    try await server.serve()
}
