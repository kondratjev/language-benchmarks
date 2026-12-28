using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Npgsql;
using StackExchange.Redis;

namespace Rw;

internal static partial class Program
{
    private static long _cacheDbQueries;
    private static readonly ConcurrentDictionary<string, Lazy<Task<string>>> CacheInflight = new();

    private static (string host, int port) ParseRedis(string raw)
    {
        if (string.IsNullOrEmpty(raw)) raw = "redis://bench-redis:6379";
        if (raw.StartsWith("redis://"))
        {
            var u = new Uri(raw);
            return (u.Host, u.Port > 0 ? u.Port : 6379);
        }
        var parts = raw.Split(':');
        return (parts[0], parts.Length > 1 ? int.Parse(parts[1]) : 6379);
    }

    private static async Task<IResult> CacheLink(string code)
    {
        try
        {
            string key = "cache:link:" + code;
            var cached = await _rdb.StringGetAsync(key);
            if (cached.HasValue)
                return JsonRaw("{\"code\":\"" + code + "\",\"url\":\"" + (string)cached + "\"}");
            Lazy<Task<string>> lazy;
            while (true)
            {
                if (CacheInflight.TryGetValue(code, out lazy)) break;
                var created = new Lazy<Task<string>>(() => FetchCache(code, _dataSource, _rdb), LazyThreadSafetyMode.ExecutionAndPublication);
                if (CacheInflight.TryAdd(code, created)) { lazy = created; break; }
            }
            try
            {
                string url = await lazy.Value;
                if (url == null) return JsonRaw("{\"error\":\"not found\"}", 404);
                return JsonRaw("{\"code\":\"" + code + "\",\"url\":\"" + url + "\"}");
            }
            finally
            {
                CacheInflight.TryRemove(new KeyValuePair<string, Lazy<Task<string>>>(code, lazy));
            }
        }
        catch
        {
            return JsonRaw("{\"error\":\"db error\"}", 500);
        }
    }

    private static IResult CacheStats() =>
        JsonRaw($"{{\"db_queries\":{Interlocked.Read(ref _cacheDbQueries)}}}");

    private static async Task<string> FetchCache(string code, NpgsqlDataSource ds, IDatabase rdb)
    {
        try
        {
            await using var conn = await ds.OpenConnectionAsync();
            await using var cmd = new NpgsqlCommand("SELECT url FROM links WHERE code = $1", conn);
            cmd.Parameters.AddWithValue(code);
            object res = await cmd.ExecuteScalarAsync();
            Interlocked.Increment(ref _cacheDbQueries);
            if (res == null || res == DBNull.Value) return null;
            string url = (string)res;
            try
            {
                await rdb.StringSetAsync("cache:link:" + code, url, TimeSpan.FromMilliseconds(100));
            }
            catch
            {
            }
            return url;
        }
        catch
        {
            Interlocked.Increment(ref _cacheDbQueries);
            return null;
        }
    }
}
