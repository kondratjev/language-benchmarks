using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Rw;

internal static partial class Program
{
    private static HttpClient _http;

    private sealed class BigItem
    {
        [JsonPropertyName("id")] public int Id { get; set; }
        [JsonPropertyName("name")] public string Name { get; set; } = "";
        [JsonPropertyName("email")] public string Email { get; set; } = "";
        [JsonPropertyName("active")] public bool Active { get; set; }
        [JsonPropertyName("score")] public int Score { get; set; }
    }

    private sealed class ParseItem
    {
        [JsonPropertyName("value")] public long Value { get; set; }
    }

    private sealed class NestedNode
    {
        [JsonPropertyName("v")] public int V { get; set; }
        [JsonPropertyName("c")]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public List<NestedNode> C { get; set; }
    }

    private static NestedNode BuildNested(int depth, int acc)
    {
        var node = new NestedNode { V = depth * 1000 + acc };
        if (depth < 6)
        {
            node.C = new List<NestedNode>(4);
            for (int i = 0; i < 4; i++)
                node.C.Add(BuildNested(depth + 1, acc * 4 + i));
        }
        return node;
    }

    private static IResult Nested()
    {
        return Results.Text(JsonSerializer.Serialize(BuildNested(0, 0)), "application/json");
    }

    private static async Task<IResult> Fortunes()
    {
        try
        {
            var rows = new List<(int Id, string Message)>();
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand("SELECT id, message FROM fortunes", conn);
            await using var r = await cmd.ExecuteReaderAsync();
            while (await r.ReadAsync())
                rows.Add((r.GetInt32(0), r.GetString(1)));
            rows.Add((0, "Additional fortune added at request time."));
            rows.Sort((a, b) => string.CompareOrdinal(a.Message, b.Message));
            var sb = new StringBuilder(1024);
            sb.Append("<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>");
            foreach (var (id, message) in rows)
            {
                sb.Append("<tr><td>");
                sb.Append(id);
                sb.Append("</td><td>");
                foreach (char c in message)
                {
                    switch (c)
                    {
                        case '&': sb.Append("&amp;"); break;
                        case '<': sb.Append("&lt;"); break;
                        case '>': sb.Append("&gt;"); break;
                        case '"': sb.Append("&quot;"); break;
                        default: sb.Append(c); break;
                    }
                }
                sb.Append("</td></tr>");
            }
            sb.Append("</table></body></html>");
            return Results.Text(sb.ToString(), "text/html; charset=utf-8", Encoding.UTF8);
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private static async Task LargeJson(HttpContext ctx)
    {
        var items = new BigItem[2000];
        for (int i = 0; i < items.Length; i++)
        {
            items[i] = new BigItem
            {
                Id = i,
                Name = $"user-{i}",
                Email = $"user-{i}@example.com",
                Active = i % 2 == 0,
                Score = (i * 37) % 1000,
            };
        }
        var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(items));
        ctx.Response.ContentType = "application/json";
        var acceptEncoding = ctx.Request.Headers.AcceptEncoding.ToString();
        if (acceptEncoding.Contains("gzip", StringComparison.OrdinalIgnoreCase))
        {
            ctx.Response.Headers["Content-Encoding"] = "gzip";
            await using var gz = new GZipStream(ctx.Response.Body, CompressionLevel.Optimal);
            await gz.WriteAsync(bytes);
        }
        else
        {
            await ctx.Response.Body.WriteAsync(bytes);
        }
    }

    private static async Task<IResult> ParseItems(HttpRequest req)
    {
        try
        {
            var items = await JsonSerializer.DeserializeAsync<List<ParseItem>>(req.Body);
            if (items == null) return JsonRaw("{\"error\":\"bad request\"}", 400);
            long sum = 0;
            for (int i = 0; i < items.Count; i++) sum += items[i].Value;
            return JsonRaw($"{{\"count\":{items.Count},\"sum\":{sum}}}");
        }
        catch (JsonException)
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
    }

    private static async Task<IResult> HashBody(HttpRequest req)
    {
        try
        {
            // Stream chunks through IncrementalHash: buffering whole 1MiB
            // bodies at c=64 spikes memory on top of the retained heap.
            using var ih = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var buf = new byte[65536];
            long total = 0;
            int n;
            while ((n = await req.Body.ReadAsync(buf.AsMemory())) > 0)
            {
                ih.AppendData(buf, 0, n);
                total += n;
            }
            var hex = Convert.ToHexStringLower(ih.GetCurrentHash());
            return JsonRaw($"{{\"sha256\":\"{hex}\",\"bytes\":{total}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
    }

    private static int ParseSlowValue(string json)
    {
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.TryGetProperty("value", out var v) && v.TryGetInt32(out var iv) ? iv : 0;
    }

    private static async Task<IResult> Aggregate(string slowBase)
    {
        try
        {
            var t1 = _http.GetStringAsync(slowBase + "/a");
            var t2 = _http.GetStringAsync(slowBase + "/b");
            var t3 = _http.GetStringAsync(slowBase + "/c");
            await Task.WhenAll(t1, t2, t3);
            int sum = ParseSlowValue(await t1) + ParseSlowValue(await t2) + ParseSlowValue(await t3);
            return JsonRaw($"{{\"ok\":true,\"sum\":{sum}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"upstream error\"}", 502);
        }
    }
}
