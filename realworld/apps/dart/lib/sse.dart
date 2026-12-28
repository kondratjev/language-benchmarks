import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:shelf/shelf.dart';

import 'app.dart';

// GET /events — SSE ticks mirroring Go events(): tick 0 immediately,
// then one `data: {"tick":N}\n\n` frame every 250ms until disconnect.
//
// Deviation from the plain Response(stream) pattern: shelf_io writes a
// streamed Response via HttpResponse.addStream, which buffers small
// chunks until close — verified empirically (headers arrive, no frame
// crossed the wire in 3s). So hijack the socket (as shelf_web_socket
// does) and flush after every frame; wire framing is unchanged.
Future<Response> events(
  App app,
  Request req,
  Map<String, String> params,
) async {
  if (!req.canHijack) {
    // Go: http.Error(w, "streaming unsupported", 500).
    return Response.internalServerError(body: 'streaming unsupported\n');
  }
  req.hijack((channel) async {
    final socket = channel.sink as Socket;
    Stream<List<int>> ticks() async* {
      var tick = 0;
      try {
        while (true) {
          if (tick > 0) {
            await Future<void>.delayed(const Duration(milliseconds: 250));
          }
          yield utf8.encode('data: {"tick":$tick}\n\n');
          tick++;
        }
      } finally {
        // Runs when the write loop below stops consuming on disconnect.
      }
    }

    try {
      socket.add(
        utf8.encode(
          'HTTP/1.1 200 OK\r\n'
          'content-type: text/event-stream\r\n'
          'cache-control: no-cache\r\n'
          '\r\n',
        ),
      );
      await socket.flush();
      await for (final frame in ticks()) {
        socket.add(frame);
        await socket.flush();
      }
    } catch (_) {
      // Peer disconnected (flush/add failed): generator finally cleaned up.
    } finally {
      socket.destroy();
    }
  });
  // Unreachable: hijack() throws HijackException.
}
