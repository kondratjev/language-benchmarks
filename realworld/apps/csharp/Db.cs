using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;
using Npgsql;

namespace Rw;

internal static partial class Program
{
    private static long _linkCounter;

    private static string ParseDbUrl(string raw)
    {
        if (string.IsNullOrEmpty(raw))
            raw = "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable";
        if (raw.StartsWith("postgres://") || raw.StartsWith("postgresql://"))
        {
            var u = new Uri(raw);
            var cred = u.UserInfo.Split(':', 2);
            return $"Host={u.Host};Port={u.Port};Database={u.AbsolutePath.TrimStart('/')};" +
                   $"Username={Uri.UnescapeDataString(cred[0])};Password={(cred.Length > 1 ? Uri.UnescapeDataString(cred[1]) : "")};" +
                   "SSL Mode=Disable;MaxPoolSize=20;Max Auto Prepare=20;Auto Prepare Min Usages=2";
        }
        return raw;
    }

    private static async Task<IResult> GetLink(string code)
    {
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand("SELECT code, url FROM links WHERE code = $1", conn);
            cmd.Parameters.AddWithValue(code);
            await using var reader = await cmd.ExecuteReaderAsync();
            if (!await reader.ReadAsync()) return JsonRaw("{\"error\":\"not found\"}", 404);
            string got = reader.GetString(0);
            string url = reader.GetString(1);
            return JsonRaw("{\"code\":\"" + got + "\",\"url\":\"" + url + "\"}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private static async Task<IResult> CreateLink(HttpRequest req)
    {
        try
        {
            using var doc = await JsonDocument.ParseAsync(req.Body);
            if (!doc.RootElement.TryGetProperty("url", out var ue) || ue.ValueKind != JsonValueKind.String)
                return JsonRaw("{\"error\":\"bad request\"}", 400);
            string url = ue.GetString();
            if (string.IsNullOrEmpty(url)) return JsonRaw("{\"error\":\"bad request\"}", 400);
            string code = "gen-" + Interlocked.Increment(ref _linkCounter);
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand("INSERT INTO links(code, url) VALUES ($1, $2)", conn);
            cmd.Parameters.AddWithValue(code);
            cmd.Parameters.AddWithValue(url);
            await cmd.ExecuteNonQueryAsync();
            return JsonRaw("{\"ok\":true}");
        }
        catch (JsonException)
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private static async Task<IResult> Queries(HttpRequest req)
    {
        int count = 20;
        if (req.Query.TryGetValue("count", out var v) && int.TryParse(v.ToString(), out var parsed))
            count = parsed;
        if (count < 1) count = 1;
        if (count > 100) count = 100;
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var batch = new NpgsqlBatch(conn);
            for (int i = 1; i <= count; i++)
            {
                var bc = new NpgsqlBatchCommand("SELECT url FROM links WHERE code = $1");
                bc.Parameters.AddWithValue($"code-{i:D4}");
                batch.BatchCommands.Add(bc);
            }
            await using var reader = await batch.ExecuteReaderAsync();
            long sum = 0;
            int got = 0;
            do
            {
                while (await reader.ReadAsync())
                {
                    sum += reader.GetString(0).Length;
                    got++;
                }
            } while (await reader.NextResultAsync());
            if (got != count) return JsonRaw("{\"error\":\"db error\"}", 500);
            return JsonRaw($"{{\"count\":{count},\"sum\":{sum}}}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private sealed class TransferReq
    {
        [JsonPropertyName("from")] public int From { get; set; }
        [JsonPropertyName("to")] public int To { get; set; }
        [JsonPropertyName("amount")] public long Amount { get; set; }
    }

    private static async Task<IResult> Transfer(HttpRequest req)
    {
        TransferReq t;
        try
        {
            t = await JsonSerializer.DeserializeAsync<TransferReq>(req.Body);
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        if (t == null || t.From < 1 || t.From > 10 || t.To < 1 || t.To > 10 || t.From == t.To || t.Amount <= 0)
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var tx = await conn.BeginTransactionAsync();
            int a = Math.Min(t.From, t.To), b = Math.Max(t.From, t.To);
            long balA, balB;
            await using (var c1 = new NpgsqlCommand("SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", conn, tx))
            {
                c1.Parameters.AddWithValue(a);
                balA = (long)(await c1.ExecuteScalarAsync())!;
            }
            await using (var c2 = new NpgsqlCommand("SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", conn, tx))
            {
                c2.Parameters.AddWithValue(b);
                balB = (long)(await c2.ExecuteScalarAsync())!;
            }
            long balFrom = t.From == a ? balA : balB;
            if (balFrom < t.Amount)
            {
                await tx.RollbackAsync();
                return JsonRaw("{\"error\":\"insufficient\"}", 400);
            }
            await using (var u1 = new NpgsqlCommand("UPDATE accounts SET balance = balance - $1 WHERE id = $2", conn, tx))
            {
                u1.Parameters.AddWithValue(t.Amount);
                u1.Parameters.AddWithValue(t.From);
                await u1.ExecuteNonQueryAsync();
            }
            await using (var u2 = new NpgsqlCommand("UPDATE accounts SET balance = balance + $1 WHERE id = $2", conn, tx))
            {
                u2.Parameters.AddWithValue(t.Amount);
                u2.Parameters.AddWithValue(t.To);
                await u2.ExecuteNonQueryAsync();
            }
            await tx.CommitAsync();
            return JsonRaw("{\"ok\":true}");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private sealed class TopLink
    {
        [JsonPropertyName("id")] public long Id { get; set; }
        [JsonPropertyName("code")] public string Code { get; set; } = "";
        [JsonPropertyName("url")] public string Url { get; set; } = "";
        [JsonPropertyName("clicks")] public int Clicks { get; set; }
        [JsonPropertyName("updated_at")] public long UpdatedAt { get; set; }
    }

    private static async Task<IResult> TopLinks()
    {
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand(
                "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100",
                conn);
            await using var r = await cmd.ExecuteReaderAsync();
            var items = new List<TopLink>(100);
            while (await r.ReadAsync())
            {
                items.Add(new TopLink
                {
                    Id = r.GetInt64(0),
                    Code = r.GetString(1),
                    Url = r.GetString(2),
                    Clicks = r.GetInt32(3),
                    UpdatedAt = r.GetInt64(4),
                });
            }
            return Results.Text(JsonSerializer.Serialize(items), "application/json");
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private sealed class BatchReq
    {
        [JsonPropertyName("count")] public int Count { get; set; }
    }

    private static async Task<IResult> BatchWrite(HttpRequest req)
    {
        BatchReq body;
        try
        {
            body = await JsonSerializer.DeserializeAsync<BatchReq>(req.Body);
        }
        catch
        {
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        }
        if (body == null || body.Count < 1 || body.Count > 100)
            return JsonRaw("{\"error\":\"bad request\"}", 400);
        var sb = new StringBuilder();
        sb.Append("INSERT INTO batch_items(n, payload) VALUES ");
        for (int i = 0; i < body.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append($"(@p{2 * i + 1},@p{2 * i + 2})");
        }
        try
        {
            await using var conn = await _dataSource.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand(sb.ToString(), conn);
            for (int i = 0; i < body.Count; i++)
            {
                cmd.Parameters.AddWithValue($"@p{2 * i + 1}", i);
                cmd.Parameters.AddWithValue($"@p{2 * i + 2}", $"batch-{i}-{new string('x', 32)}");
            }
            await cmd.ExecuteNonQueryAsync();
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
        return JsonRaw($"{{\"ok\":true,\"rows\":{body.Count}}}");
    }
}
