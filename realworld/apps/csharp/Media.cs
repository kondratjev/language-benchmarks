using System.Buffers;
using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Rw;

internal static partial class Program
{
    private const int UploadSlots = 64;
    private const int StreamChunk = 64 * 1024;
    private const int StreamParts = 16;

    private static readonly byte[] StreamBytes = MakeStreamChunk();
    private static long _uploadCounter;
    private static long _mediaCounter;
    private static FileStream[,] _uploadFiles;
    private static IAmazonS3 _s3;
    private static string _s3Bucket;

    private static byte[] MakeStreamChunk()
    {
        var b = new byte[StreamChunk];
        for (int i = 0; i < b.Length; i++) b[i] = (byte)((i * 31 + 7) & 0xff);
        return b;
    }

    private static async Task<IResult> UploadFile(IFormFileCollection files)
    {
        try
        {
            int slot = (int)((ulong)(Interlocked.Increment(ref _uploadCounter) - 1) % UploadSlots);
            int fileIndex = 0;
            long totalBytes = 0;
            foreach (var file in files)
            {
                using var ms = new MemoryStream(100 * 1024 + 4096);
                using var src = file.OpenReadStream();
                await src.CopyToAsync(ms);
                if (fileIndex < 2)
                {
                    _uploadFiles[slot, fileIndex].SetLength(ms.Length);
                    RandomAccess.Write(_uploadFiles[slot, fileIndex].SafeFileHandle, ms.GetBuffer().AsSpan(0, (int)ms.Length), 0);
                }
                totalBytes += ms.Length;
                fileIndex++;
            }
            if (fileIndex == 0) return JsonRaw("{\"error\":\"bad request\"}", 400);
            return JsonRaw($"{{\"ok\":true,\"files\":{fileIndex},\"bytes\":{totalBytes}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
    }

    private static async Task<IResult> CreateMedia(HttpRequest req)
    {
        byte[] body;
        try
        {
            using var ms = new MemoryStream();
            var buf = new byte[81920];
            int n;
            while ((n = await req.Body.ReadAsync(buf)) > 0)
            {
                int take = Math.Min(n, (4 << 20) - (int)ms.Length);
                if (take > 0) ms.Write(buf, 0, take);
                if (ms.Length >= (4 << 20)) break;
            }
            body = ms.ToArray();
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        string key = $"media-{Environment.ProcessId}-{Interlocked.Increment(ref _mediaCounter)}.bin";
        try
        {
            using var ms = new MemoryStream(body);
            await _s3.PutObjectAsync(new PutObjectRequest
            {
                BucketName = _s3Bucket,
                Key = key,
                InputStream = ms,
            });
        }
        catch
        {
            return JsonRaw("{\"error\":\"s3 error\"}", 500);
        }
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand("INSERT INTO media(object_key, bytes) VALUES ($1, $2)", conn);
            cmd.Parameters.AddWithValue(key);
            cmd.Parameters.AddWithValue(body.Length);
            await cmd.ExecuteNonQueryAsync();
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
        return JsonRaw($"{{\"ok\":true,\"bytes\":{body.Length}}}");
    }

    private static async Task<IResult> ReadMedia()
    {
        try
        {
            using var obj = await _s3.GetObjectAsync(_s3Bucket, "media-fixture.bin");
            using var ms = new MemoryStream();
            await obj.ResponseStream.CopyToAsync(ms);
            return Results.Bytes(ms.ToArray(), "application/octet-stream");
        }
        catch
        {
            return JsonRaw("{\"error\":\"s3 error\"}", 500);
        }
    }

    private static async Task StreamHandler(HttpContext ctx)
    {
        ctx.Response.ContentType = "application/octet-stream";
        ctx.Response.ContentLength = StreamChunk * StreamParts;
        var body = ctx.Response.Body;
        for (int i = 0; i < StreamParts; i++)
        {
            await body.WriteAsync(StreamBytes, 0, StreamBytes.Length);
        }
    }

    private static async Task EventsHandler(HttpContext ctx)
    {
        ctx.Response.ContentType = "text/event-stream";
        ctx.Response.Headers.CacheControl = "no-cache";
        var ct = ctx.RequestAborted;
        var writer = ctx.Response.BodyWriter;
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(250));
        try
        {
            for (int tick = 0; ; tick++)
            {
                if (ct.IsCancellationRequested) break;
                var payload = System.Text.Encoding.UTF8.GetBytes($"data: {{\"tick\":{tick}}}\n\n");
                payload.CopyTo(writer.GetSpan(payload.Length));
                writer.Advance(payload.Length);
                var flushed = await writer.FlushAsync(ct);
                if (flushed.IsCompleted || flushed.IsCanceled) break;
                if (!await timer.WaitForNextTickAsync(ct)) break;
            }
        }
        catch (OperationCanceledException) { }
        catch (IOException) { }
    }

    private static async Task WsHandler(HttpContext ctx)
    {
        if (!ctx.WebSockets.IsWebSocketRequest)
        {
            ctx.Response.StatusCode = 400;
            return;
        }
        using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
        var ct = ctx.RequestAborted;
        // Discard incoming data and notice the close frame; Kestrel handles ping->pong.
        var recvTask = Task.Run(async () =>
        {
            var buf = new byte[1024];
            try
            {
                while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    var r = await ws.ReceiveAsync(buf, ct);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                }
            }
            catch { }
        });
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(250));
        var writer = new ArrayBufferWriter<byte>();
        try
        {
            for (int tick = 0; ; tick++)
            {
                if (ct.IsCancellationRequested || recvTask.IsCompleted || ws.State != WebSocketState.Open) break;
                var payload = $"{{\"tick\":{tick}}}";
                writer.Clear();
                int len = Encoding.UTF8.GetByteCount(payload);
                int written = Encoding.UTF8.GetBytes(payload, writer.GetSpan(len));
                writer.Advance(written);
                await ws.SendAsync(writer.WrittenMemory, WebSocketMessageType.Text, true, ct);
                if (!await timer.WaitForNextTickAsync(ct)) break;
            }
        }
        catch (OperationCanceledException) { }
        catch (WebSocketException) { }
        catch (IOException) { }
        catch (InvalidOperationException) { }
        finally
        {
            if (ws.State == WebSocketState.Open)
            {
                try { await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, CancellationToken.None); } catch { }
            }
            try { await recvTask; } catch { }
        }
    }

    // shortcut: per-socket SemaphoreSlim serializes concurrent broadcasts to one socket (WebSocket allows one outstanding send); fine at 200 conns.
    private static readonly ConcurrentDictionary<WebSocket, SemaphoreSlim> _bcast = new();

    private static async Task WsBroadcastHandler(HttpContext ctx)
    {
        if (!ctx.WebSockets.IsWebSocketRequest)
        {
            ctx.Response.StatusCode = 400;
            return;
        }
        using var ws = await ctx.WebSockets.AcceptWebSocketAsync();
        var sendLock = new SemaphoreSlim(1, 1);
        _bcast[ws] = sendLock;
        var ct = ctx.RequestAborted;
        var buf = new byte[4096];
        var msg = new ArrayBufferWriter<byte>();
        try
        {
            while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
            {
                var r = await ws.ReceiveAsync(buf.AsMemory(), ct);
                if (r.MessageType == WebSocketMessageType.Close) break;
                msg.Write(buf.AsSpan(0, r.Count));
                if (!r.EndOfMessage) continue;
                if (r.MessageType == WebSocketMessageType.Text)
                {
                    var data = msg.WrittenMemory.ToArray();
                    foreach (var (target, gate) in _bcast)
                    {
                        if (target.State != WebSocketState.Open) continue;
                        var payload = new ReadOnlyMemory<byte>(data);
                        await gate.WaitAsync(ct).ConfigureAwait(false);
                        try
                        {
                            if (target.State == WebSocketState.Open)
                                await target.SendAsync(payload, WebSocketMessageType.Text, true, ct).ConfigureAwait(false);
                        }
                        catch { }
                        finally { gate.Release(); }
                    }
                }
                msg.Clear();
            }
        }
        catch { }
        finally
        {
            _bcast.TryRemove(ws, out _);
            if (ws.State == WebSocketState.Open)
            {
                try { await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, CancellationToken.None); } catch { }
            }
        }
    }
}
