import 'dart:async';
import 'dart:io';

import 'package:fixnum/fixnum.dart';
import 'package:grpc/grpc.dart';

import 'events/events.pbgrpc.dart';

class EventStreamService extends EventStreamServiceBase {
  EventStreamService();

  @override
  Stream<TickEvent> subscribe(ServiceCall call, SubscribeRequest req) async* {
    var i = 0;
    while (!call.isCanceled) {
      yield TickEvent(tick: Int64(i));
      try {
        await Future<void>.delayed(const Duration(milliseconds: 250));
      } catch (_) {
        break;
      }
      i++;
    }
  }

  @override
  Future<UnaryResponse> unary(ServiceCall call, UnaryRequest req) async {
    return UnaryResponse(id: req.id, result: req.id * 31 + req.n);
  }

  @override
  Future<UploadSummary> upload(ServiceCall call, Stream<Chunk> request) async {
    var count = Int64(0);
    var sum = Int64(0);
    await for (final chunk in request) {
      count += Int64(1);
      sum += chunk.n;
    }
    return UploadSummary(count: count, sum: sum);
  }
}

Future<void> startGrpcServer() async {
  final server = Server.create(
    services: [EventStreamService()],
    codecRegistry: CodecRegistry(),
  );
  await server.serve(address: InternetAddress.anyIPv4, port: 8001);
}
